// Settings catalogue helpers (v0.13.0). The data lives in docs/mqtt_schema/config_catalog.json,
// shipped as schemas/config_catalog.json; these functions only wrap it. The rules they follow
// are in validation_rules.md, "Configuration and the settings catalogue", and the cases in
// schemas/config_catalog_vectors.json hold this file, the firmware and the backend to the
// same answers.
import { config_catalog_json } from './schema_data.js';
import type {
  ConfigCatalog,
  ConfigRejectReason,
  ConfigRole,
  ConfigSection,
  ConfigSetting,
} from './types.js';

/** The settings catalogue, as shipped in schemas/config_catalog.json. */
export const configCatalog = config_catalog_json as unknown as ConfigCatalog;

const has = (object: object, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(object, key);

/** A section of the catalogue by its name; undefined when there is none ('all' is not one). */
export function configSection(
  name: string,
  catalog: ConfigCatalog = configCatalog
): ConfigSection | undefined {
  return typeof name === 'string' && has(catalog.sections, name)
    ? catalog.sections[name]
    : undefined;
}

export interface ConfigCheckOptions {
  /** The edition the device was built from: `metadata.catalog_version` of its reports. */
  catalogVersion: number;
  /** The device's role: a section of another role is unknown to it. */
  role: ConfigRole;
  /**
   * What the device holds in the section, by setting name. A rule between two settings is
   * judged with the asked value where one is given and with this one otherwise; when the
   * other value is not here, the rule is left to the device.
   */
  current?: Readonly<Record<string, unknown>>;
  /** Another catalogue than the one this package ships. */
  catalog?: ConfigCatalog;
}

export type ConfigCheckResult =
  | { ok: true }
  | { ok: false; errorCode: 'UNKNOWN_SECTION' }
  | { ok: false; errorCode: 'CONFIG_REFUSED'; rejected: Record<string, ConfigRejectReason> };

/** Whether a setting may be changed from the platform on a device of that edition. */
export function isConfigSettingWritable(setting: ConfigSetting, catalogVersion: number): boolean {
  return (
    setting.access !== 'device' &&
    typeof setting.writable_since === 'number' &&
    setting.writable_since <= catalogVersion
  );
}

function utf8Length(text: string): number {
  let bytes = 0;
  for (const character of text) {
    const code = character.codePointAt(0) as number;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

function hasControlCharacter(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

// A pattern is ^[A-Za-z0-9<others>]+$ or the same with *: the characters a value may hold.
function allowedBy(pattern: string, text: string): boolean {
  const others = pattern.slice('^[A-Za-z0-9'.length, pattern.lastIndexOf(']'));
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const plain = (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9');
    if (!plain && !others.includes(c)) return false;
  }
  return true;
}

function refusalOf(
  setting: ConfigSetting,
  value: unknown,
  catalogVersion: number
): ConfigRejectReason | null {
  if (!isConfigSettingWritable(setting, catalogVersion)) return 'not_writable';
  switch (setting.type) {
    case 'boolean':
      return typeof value === 'boolean' ? null : 'invalid_type';
    case 'integer':
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) return 'invalid_type';
      if (setting.type === 'integer' && !Number.isInteger(value)) return 'invalid_type';
      if (setting.minimum !== undefined && value < setting.minimum) return 'out_of_range';
      if (setting.maximum !== undefined && value > setting.maximum) return 'out_of_range';
      return null;
    case 'string': {
      if (typeof value !== 'string') return 'invalid_type';
      const length = utf8Length(value);
      if (length < (setting.min_bytes ?? 0)) return 'out_of_range';
      if (setting.max_bytes !== undefined && length > setting.max_bytes) return 'out_of_range';
      if (hasControlCharacter(value)) return 'out_of_range';
      if (setting.pattern !== undefined && !allowedBy(setting.pattern, value))
        return 'out_of_range';
      return null;
    }
    case 'enum':
      return typeof value === 'string' && (setting.values ?? []).includes(value)
        ? null
        : 'invalid_type';
    default:
      return 'invalid_type';
  }
}

function holds(op: string, a: number, b: number): boolean {
  return op === 'gte' ? a >= b : op === 'gt' ? a > b : op === 'ne' ? a !== b : true;
}

/**
 * What a device answers to a CONFIG_SET_COMMAND (Type 406) for `section` with `values`:
 * accepted, or refused with the reason for each refused setting, as it puts them in
 * `rejected_config` of its CONFIG_SET_RESPONSE (Type 403). A change is all or nothing, so
 * one refused setting refuses the change.
 */
export function checkConfigChange(
  section: string,
  values: Readonly<Record<string, unknown>>,
  options: ConfigCheckOptions
): ConfigCheckResult {
  const found = configSection(section, options.catalog ?? configCatalog);
  if (!found || !found.roles.includes(options.role)) {
    return { ok: false, errorCode: 'UNKNOWN_SECTION' };
  }
  const rejected: Record<string, ConfigRejectReason> = {};
  for (const name of Object.keys(values)) {
    const reason = has(found.settings, name)
      ? refusalOf(found.settings[name], values[name], options.catalogVersion)
      : 'unknown_setting';
    if (reason) rejected[name] = reason;
  }
  const current = options.current ?? {};
  for (const rule of found.rules ?? []) {
    const sides = [rule.a, rule.b];
    const given = sides.filter((name) => has(values, name));
    // Judged only when the change names a side, and never on a value already refused.
    if (given.length === 0 || given.some((name) => has(rejected, name))) continue;
    const [a, b] = sides.map((name) => (has(values, name) ? values[name] : current[name]));
    if (typeof a !== 'number' || typeof b !== 'number') continue;
    if (!holds(rule.op, a, b)) for (const name of given) rejected[name] = 'conflict';
  }
  return Object.keys(rejected).length === 0
    ? { ok: true }
    : { ok: false, errorCode: 'CONFIG_REFUSED', rejected };
}
