import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Ajv from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import {
  checkConfigChange,
  configCatalog,
  configSection,
  isConfigSettingWritable,
} from '../../src/config';
import type { ConfigCatalog, ConfigSetting } from '../../src/types';
import { validators } from '../../src/validators';

function readJson(name: string): any {
  return JSON.parse(readFileSync(resolve(process.cwd(), 'docs/mqtt_schema', name), 'utf8'));
}

const catalogFile = readJson('config_catalog.json');
const catalogSchema = readJson('config_catalog.schema.json');
const vectors = readJson('config_catalog_vectors.json');

const ajv = new Ajv({ strict: true, allErrors: true });
const validCatalog = ajv.compile(catalogSchema);

const allSettings: Array<[string, string, ConfigSetting]> = [];
for (const [sectionName, section] of Object.entries(configCatalog.sections)) {
  for (const [name, setting] of Object.entries(section.settings)) {
    allSettings.push([sectionName, name, setting]);
  }
}

describe('settings catalogue data', () => {
  it('is the file in docs/mqtt_schema', () => {
    expect(configCatalog).toEqual(catalogFile);
  });

  it('has the shape config_catalog.schema.json describes', () => {
    expect(validCatalog(catalogFile), JSON.stringify(validCatalog.errors)).toBe(true);
  });

  it('holds 95 settings in 14 sections: 6 secret, 9 set at the board only', () => {
    expect(Object.keys(configCatalog.sections)).toEqual([
      'sensors',
      'power',
      'calibration',
      'identity',
      'logging',
      'display',
      'sensor_slots',
      'network',
      'mqtt',
      'links',
      'encoding',
      'lora',
      'lte',
      'platform',
    ]);
    expect(allSettings).toHaveLength(95);
    expect(allSettings.filter(([, , s]) => s.secret).map(([a, b]) => `${a}.${b}`)).toEqual([
      'network.wifi_password',
      'network.mesh_password',
      'encoding.key',
      'lte.apn_password',
      'lte.sim_pin',
      'platform.mqtt_password',
    ]);
    expect(allSettings.filter(([, , s]) => s.access === 'device')).toHaveLength(9);
  });

  // A published name on a changeable setting is permanent (validation_rules.md,
  // "Names are kept"). This list may grow; a line that changes or goes is a
  // breaking change, whatever else passes.
  it('keeps every changeable setting as it was published', () => {
    const published: Record<string, Partial<ConfigSetting>> = {
      'sensors.read_interval_ms': { type: 'integer', minimum: 1000, maximum: 3600000 },
      'sensors.transmission_interval_ms': { type: 'integer', minimum: 10000, maximum: 7200000 },
      'power.deep_sleep_enabled': { type: 'boolean' },
      'power.deep_sleep_interval_ms': { type: 'integer', minimum: 30000, maximum: 86400000 },
      'calibration.temperature_offset': { type: 'number', minimum: -20, maximum: 20 },
      'calibration.humidity_offset': { type: 'number', minimum: -30, maximum: 30 },
      'calibration.pressure_offset': { type: 'number', minimum: -200, maximum: 200 },
      'identity.device_name': { type: 'string', min_bytes: 1, max_bytes: 31 },
      'identity.device_location': { type: 'string', min_bytes: 1, max_bytes: 63 },
      'logging.level': { type: 'enum', values: ['none', 'error', 'warn', 'info', 'debug'] },
      'logging.timestamps_enabled': { type: 'boolean' },
      'logging.module_filter': { type: 'string', min_bytes: 0, max_bytes: 63 },
    };
    const changeable = allSettings.filter(([, , s]) => s.writable_since !== undefined);
    expect(changeable.map(([a, b]) => `${a}.${b}`).sort()).toEqual(Object.keys(published).sort());
    for (const [sectionName, name, setting] of changeable) {
      expect(setting, `${sectionName}.${name}`).toMatchObject(published[`${sectionName}.${name}`]);
      expect(setting.writable_since, `${sectionName}.${name}`).toBe(1);
    }
    expect(configCatalog.sections.sensors.rules).toEqual([
      { op: 'gte', a: 'transmission_interval_ms', b: 'read_interval_ms' },
    ]);
  });

  it('says nothing the schema cannot check that would be wrong', () => {
    for (const [sectionName, name, setting] of allSettings) {
      const where = `${sectionName}.${name}`;
      if (setting.writable_since !== undefined) {
        expect(setting.writable_since, where).toBeLessThanOrEqual(configCatalog.catalog_version);
      }
      if (setting.minimum !== undefined && setting.maximum !== undefined) {
        expect(setting.minimum, where).toBeLessThanOrEqual(setting.maximum);
        if (setting.type === 'integer') {
          expect(Number.isInteger(setting.minimum) && Number.isInteger(setting.maximum), where).toBe(
            true
          );
        }
      }
      if (setting.max_bytes !== undefined) {
        expect(setting.min_bytes ?? 0, where).toBeLessThanOrEqual(setting.max_bytes);
      }
    }
    for (const [sectionName, section] of Object.entries(configCatalog.sections)) {
      for (const rule of section.rules ?? []) {
        for (const side of [rule.a, rule.b]) {
          expect(['integer', 'number'], `${sectionName}: ${side}`).toContain(
            section.settings[side]?.type
          );
        }
        expect(rule.a, sectionName).not.toBe(rule.b);
      }
    }
  });

  // validation_rules.md, "Size": the worst complete report of a section, with
  // its envelope, a correlation ID and the part counters, in one message.
  it('keeps the largest report of every section within 1,024 bytes', () => {
    const worst = (setting: ConfigSetting): unknown => {
      if (setting.secret) return null;
      switch (setting.type) {
        case 'boolean':
          return false;
        case 'integer':
          return setting.maximum ?? -1000000000;
        case 'number':
          return -1234.5678;
        case 'enum':
          return [...(setting.values as readonly string[])].sort((a, b) => b.length - a.length)[0];
        default:
          return 'W'.repeat(setting.max_bytes as number);
      }
    };
    const sizes: Record<string, number> = {};
    for (const [sectionName, section] of Object.entries(configCatalog.sections)) {
      const values: Record<string, unknown> = {};
      for (const [name, setting] of Object.entries(section.settings)) values[name] = worst(setting);
      const message = {
        schema_version: 1,
        message_type: 405,
        device_id: 'ALT-588C81A32BAC',
        device_type: 'sensor',
        timestamp: '2026-12-29T22:30:00.000Z',
        firmware_version: '3.1.0-dev.260+abcdef0',
        correlation_id: 'c'.repeat(36),
        metadata: { catalog_version: 1, part: 14, parts: 14, is_configured: true },
        configuration: { [sectionName]: values },
      };
      expect(validators.configGetResponse(message).valid, sectionName).toBe(true);
      sizes[sectionName] = Buffer.byteLength(JSON.stringify(message), 'utf8');
      expect(sizes[sectionName], sectionName).toBeLessThanOrEqual(1024);
    }
    expect(Math.max(...Object.values(sizes))).toBe(sizes.lte);
  });
});

describe('config_catalog.schema.json refuses a malformed catalogue', () => {
  const broken = (change: (catalog: any) => void): boolean => {
    const copy = JSON.parse(JSON.stringify(catalogFile));
    change(copy);
    return validCatalog(copy) as boolean;
  };
  const sensors = (catalog: any) => catalog.sections.sensors.settings;
  const cases: Array<[string, (catalog: any) => void]> = [
    ['a misspelt key on a setting', (c) => (sensors(c).read_interval_ms.writeable_since = 1)],
    ['a misspelt key on a section', (c) => (c.sections.sensors.role = ['sensor'])],
    ['an unknown type', (c) => (sensors(c).read_interval_ms.type = 'int')],
    ['a setting without a description', (c) => delete sensors(c).read_interval_ms.description],
    ['a setting name with a capital', (c) => (sensors(c).ReadInterval = { type: 'boolean', description: 'x' })],
    ['a section name with a dash', (c) => (c.sections['sensor-slots'] = c.sections.sensor_slots)],
    ['a changeable number without limits', (c) => delete sensors(c).read_interval_ms.minimum],
    ['one limit without the other', (c) => (c.sections.display.settings.brightness.maximum = 255)],
    ['limits on a boolean', (c) => (c.sections.power.settings.deep_sleep_enabled.minimum = 0)],
    ['an enumeration without its words', (c) => delete c.sections.logging.settings.level.values],
    ['an enumeration of one word', (c) => (c.sections.logging.settings.level.values = ['info'])],
    ['words on a number', (c) => (sensors(c).read_interval_ms.values = ['fast', 'slow'])],
    ['text without its longest length', (c) => delete c.sections.identity.settings.device_name.max_bytes],
    ['a secret that is not text', (c) => (c.sections.display.settings.enabled.secret = true)],
    ['secret set to false', (c) => (c.sections.network.settings.wifi_password.secret = false)],
    ['a pattern in another form', (c) => (c.sections.identity.settings.device_name.pattern = '^[a-z]{1,8}$')],
    ['a pattern on a number', (c) => (sensors(c).read_interval_ms.pattern = '^[A-Za-z0-9]+$')],
    ['set at the board only and changeable', (c) => (c.sections.network.settings.mesh_channel.writable_since = 1)],
    ['an unknown access', (c) => (c.sections.network.settings.mesh_channel.access = 'platform')],
    ['an unknown unit', (c) => (sensors(c).read_interval_ms.unit = 'seconds')],
    ['an unknown role', (c) => (c.sections.sensors.roles = ['sensor', 'bridge'])],
    ['a section without settings', (c) => (c.sections.sensors.settings = {})],
    ['an unknown rule', (c) => (c.sections.sensors.rules[0].op = 'lte')],
    ['edition zero', (c) => (c.catalog_version = 0)],
    ['another catalogue name', (c) => (c.catalog = 'alteriom')],
  ];
  it.each(cases)('%s', (_name, change) => {
    expect(broken(change)).toBe(false);
  });

  it('and accepts the same file untouched', () => {
    expect(broken(() => undefined)).toBe(true);
  });
});

describe('checkConfigChange against config_catalog_vectors.json', () => {
  it('is written for the edition this package ships', () => {
    expect(vectors.catalog).toBe(configCatalog.catalog);
    expect(vectors.catalog_version).toBe(configCatalog.catalog_version);
    expect(vectors.cases.length).toBeGreaterThanOrEqual(50);
  });

  it('exercises every reason a check can give, and both error codes', () => {
    const reasons = new Set<string>();
    const codes = new Set<string>();
    for (const one of vectors.cases) {
      if (one.expected.error_code) codes.add(one.expected.error_code);
      for (const reason of Object.values(one.expected.rejected_config ?? {})) {
        reasons.add(reason as string);
      }
    }
    expect([...reasons].sort()).toEqual([
      'conflict',
      'invalid_type',
      'not_writable',
      'out_of_range',
      'unknown_setting',
    ]);
    expect([...codes].sort()).toEqual(['CONFIG_REFUSED', 'UNKNOWN_SECTION']);
  });

  it.each(vectors.cases.map((one: any) => [one.name, one]))('%s', (_name, one: any) => {
    const result = checkConfigChange(one.section, one.values, {
      catalogVersion: one.catalog_version,
      role: one.role,
      current: one.current,
    });
    const asAnswer = result.ok
      ? { status: 'ok' }
      : result.errorCode === 'CONFIG_REFUSED'
        ? { status: 'rejected', error_code: result.errorCode, rejected_config: result.rejected }
        : { status: 'rejected', error_code: result.errorCode };
    expect(asAnswer).toEqual(one.expected);
  });

  it('gives answers a 403 can carry', () => {
    for (const one of vectors.cases) {
      const message = {
        schema_version: 1,
        message_type: 403,
        device_id: 'ALT-588C81A32BAC',
        device_type: one.role,
        timestamp: '2026-12-29T22:31:00Z',
        firmware_version: '3.1.0',
        result: { section: one.section, ...one.expected },
      };
      expect(validators.configSetResponse(message).valid, one.name).toBe(true);
    }
  });
});

describe('checkConfigChange beyond the vectors', () => {
  const twoEditions: ConfigCatalog = {
    catalog: 'alteriom-config',
    catalog_version: 2,
    sections: {
      display: {
        title: 'Display',
        roles: ['sensor', 'gateway'],
        settings: {
          brightness: { type: 'integer', minimum: 0, maximum: 255, writable_since: 2, description: 'x' },
          dim_to: { type: 'integer', minimum: 0, maximum: 255, writable_since: 2, description: 'x' },
          contrast: { type: 'integer', minimum: 0, maximum: 255, writable_since: 2, description: 'x' },
        },
        rules: [
          { op: 'gt', a: 'brightness', b: 'dim_to' },
          { op: 'ne', a: 'contrast', b: 'dim_to' },
        ],
      },
    },
  };
  const on = (catalogVersion: number, values: Record<string, unknown>, current = {}) =>
    checkConfigChange('display', values, { catalogVersion, role: 'sensor', current, catalog: twoEditions });

  it('refuses on an older device what a later edition made changeable', () => {
    expect(on(1, { brightness: 200 })).toEqual({
      ok: false,
      errorCode: 'CONFIG_REFUSED',
      rejected: { brightness: 'not_writable' },
    });
    expect(on(2, { brightness: 200 })).toEqual({ ok: true });
    expect(isConfigSettingWritable(twoEditions.sections.display.settings.brightness, 1)).toBe(false);
    expect(isConfigSettingWritable(twoEditions.sections.display.settings.brightness, 2)).toBe(true);
    expect(isConfigSettingWritable(configCatalog.sections.network.settings.mesh_channel, 99)).toBe(false);
  });

  it('judges gt and ne as it judges gte', () => {
    expect(on(2, { brightness: 100 }, { dim_to: 100 })).toMatchObject({ rejected: { brightness: 'conflict' } });
    expect(on(2, { brightness: 101 }, { dim_to: 100 })).toEqual({ ok: true });
    expect(on(2, { contrast: 100 }, { dim_to: 100 })).toMatchObject({ rejected: { contrast: 'conflict' } });
    expect(on(2, { contrast: 99 }, { dim_to: 100 })).toEqual({ ok: true });
    // One setting in two rules, both broken: named once.
    expect(on(2, { dim_to: 50 }, { brightness: 50, contrast: 50 })).toEqual({
      ok: false,
      errorCode: 'CONFIG_REFUSED',
      rejected: { dim_to: 'conflict' },
    });
  });

  it('leaves a rule to the device when the other value is not known', () => {
    expect(on(2, { brightness: 100 })).toEqual({ ok: true });
    expect(
      checkConfigChange('sensors', { transmission_interval_ms: 10000 }, { catalogVersion: 1, role: 'sensor' })
    ).toEqual({ ok: true });
  });

  it('leaves alone a rule the change does not touch, even one already broken', () => {
    expect(on(2, { contrast: 7 }, { brightness: 10, dim_to: 200 })).toEqual({ ok: true });
  });

  it('takes no name from the prototype of an object for a section or a setting', () => {
    expect(configSection('constructor')).toBeUndefined();
    expect(configSection('__proto__')).toBeUndefined();
    expect(configSection('all')).toBeUndefined();
    expect(configSection('sensors')?.title).toBe('Measurements');
    expect(
      checkConfigChange('sensors', { constructor: 1, toString: 2 }, { catalogVersion: 1, role: 'sensor' })
    ).toEqual({
      ok: false,
      errorCode: 'CONFIG_REFUSED',
      rejected: { constructor: 'unknown_setting', toString: 'unknown_setting' },
    });
    expect(checkConfigChange('toString', {}, { catalogVersion: 1, role: 'sensor' })).toEqual({
      ok: false,
      errorCode: 'UNKNOWN_SECTION',
    });
  });

  it('counts text in UTF-8 bytes, a character outside the basic plane as four', () => {
    const place = (text: string) =>
      checkConfigChange('identity', { device_location: text }, { catalogVersion: 1, role: 'gateway' }).ok;
    expect(place('\u{1F341}'.repeat(15) + 'abc')).toBe(true); // 63 bytes
    expect(place('\u{1F341}'.repeat(16))).toBe(false); // 64 bytes
    expect(place('\u20AC'.repeat(21))).toBe(true); // 63 bytes
    expect(place('\u20AC'.repeat(21) + 'a')).toBe(false);
  });
});

describe('the new optional fields of codes 403 and 405', () => {
  const base = {
    schema_version: 1,
    device_id: 'ALT-588C81A32BAC',
    device_type: 'sensor',
    timestamp: '2026-12-29T22:31:00Z',
    firmware_version: '3.1.0',
  };
  const result403 = (rejected_config: unknown) =>
    validators.configSetResponse({
      ...base,
      message_type: 403,
      result: { status: 'rejected', section: 'sensors', error_code: 'CONFIG_REFUSED', rejected_config },
    }).valid;
  const report405 = (extra: Record<string, unknown>) =>
    validators.configGetResponse({ ...base, message_type: 405, configuration: {}, ...extra }).valid;

  it('403 takes a reason per refused setting, known or not yet known', () => {
    expect(result403({ read_interval_ms: 'out_of_range' })).toBe(true);
    expect(result403({ read_interval_ms: 'a_reason_of_a_later_firmware' })).toBe(true);
    expect(result403({})).toBe(true);
  });

  it.each([
    ['a list of names', ['read_interval_ms']],
    ['a reason that is not a string', { read_interval_ms: 4 }],
    ['a reason that is a sentence', { read_interval_ms: 'Out of range' }],
    ['an empty reason', { read_interval_ms: '' }],
    ['a reason longer than 32 characters', { read_interval_ms: 'x'.repeat(33) }],
    ['a reason per setting as an object', { read_interval_ms: { reason: 'out_of_range' } }],
  ])('403 refuses rejected_config as %s', (_name, rejected_config) => {
    expect(result403(rejected_config)).toBe(false);
  });

  it('405 takes the edition, the part counters and an error, and no correlation_id', () => {
    expect(report405({ metadata: { catalog_version: 1, part: 2, parts: 13 } })).toBe(true);
    expect(report405({ error_code: 'SENSOR_UNREACHABLE', error_message: 'Not heard from' })).toBe(true);
    expect(report405({})).toBe(true);
  });

  it.each([
    ['edition zero', { metadata: { catalog_version: 0 } }],
    ['an edition in a string', { metadata: { catalog_version: '1' } }],
    ['an edition with a fraction', { metadata: { catalog_version: 1.5 } }],
    ['part zero', { metadata: { part: 0, parts: 2 } }],
    ['parts zero', { metadata: { part: 1, parts: 0 } }],
    ['an error code of 65 characters', { error_code: 'E'.repeat(65) }],
    ['an error code that is a number', { error_code: 404 }],
    ['an error message of 257 characters', { error_message: 'm'.repeat(257) }],
  ])('405 refuses %s', (_name, extra) => {
    expect(report405(extra)).toBe(false);
  });
});
