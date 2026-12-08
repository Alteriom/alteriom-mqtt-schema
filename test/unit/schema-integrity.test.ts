import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import { classifyAndValidate, validators } from '../../src/validators';

const schemaDirectory = resolve(process.cwd(), 'docs/mqtt_schema');
const schemaFiles = readdirSync(schemaDirectory).filter((f) => f.endsWith('.schema.json'));

function readSchema(fileName: string): Record<string, any> {
  return JSON.parse(readFileSync(resolve(schemaDirectory, fileName), 'utf8'));
}

describe('schema integrity', () => {
  // The shipped validators compile with strict: false, which tolerates unknown
  // keywords and typos. Compiling every schema strictly here keeps them clean.
  it.each(schemaFiles)('%s compiles under Ajv strict mode', (file) => {
    const ajv = new Ajv({ strict: true, allErrors: true, allowUnionTypes: true });
    addFormats(ajv);
    ajv.addSchema(readSchema('envelope.schema.json'), 'envelope.schema.json');
    if (file === 'envelope.schema.json') {
      expect(ajv.getSchema('envelope.schema.json')).toBeDefined();
      return;
    }
    expect(() => ajv.compile(readSchema(file))).not.toThrow();
  });

  it('lists every schema in the v1 bundle', () => {
    const bundle = readSchema('mqtt_v1_bundle.json');
    expect(Object.values(bundle.schemas).sort()).toEqual([...schemaFiles].sort());
  });

  it('accepts every code in the envelope enum as a classifier fast path', () => {
    const codes: number[] = readSchema('envelope.schema.json').properties.message_type.enum;
    const base = {
      schema_version: 1,
      device_id: 'X1',
      device_type: 'sensor',
      timestamp: '2026-12-07T12:00:00Z',
      firmware_version: '1.0.0',
    };
    for (const code of codes) {
      const { kind } = classifyAndValidate({ ...base, message_type: code });
      expect(kind, `code ${code}`).toBeDefined();
      expect(Object.keys(validators)).toContain(kind);
    }
  });
});

describe('invalid payloads are rejected', () => {
  const base = {
    schema_version: 1,
    device_id: 'SN789',
    device_type: 'sensor',
    timestamp: '2026-12-07T12:00:00Z',
    firmware_version: 'SN 2.4.1',
  };

  const cases: Array<[string, keyof typeof validators, Record<string, unknown>]> = [
    ['wrong schema_version', 'sensorData', { ...base, schema_version: 2, sensors: {} }],
    ['device_id with a space', 'sensorData', { ...base, device_id: 'bad id', sensors: {} }],
    [
      'timestamp without time zone',
      'sensorData',
      { ...base, timestamp: '2026-12-07T12:00:00', sensors: {} },
    ],
    ['unknown device_type', 'deviceStatus', { ...base, device_type: 'phone', status: 'online' }],
    [
      'missing firmware_version',
      'sensorData',
      { ...base, firmware_version: undefined, sensors: {} },
    ],
    ['sensors not an object', 'sensorData', { ...base, sensors: 5 }],
    ['latitude out of range', 'sensorData', { ...base, sensors: {}, location: { latitude: 91 } }],
    [
      'unknown transport protocol',
      'sensorData',
      { ...base, sensors: {}, transport_metadata: { protocol: 'carrier-pigeon' } },
    ],
    [
      'MQTT qos 3',
      'sensorData',
      { ...base, sensors: {}, transport_metadata: { mqtt: { qos: 3 } } },
    ],
    ['command name not snake_case', 'command', { ...base, event: 'command', command: 'Restart' }],
    [
      'command timeout too short',
      'command',
      { ...base, event: 'command', command: 'restart', timeout_ms: 10 },
    ],
    ['command response without success', 'commandResponse', { ...base, event: 'command_response' }],
    [
      'config set response with unknown status',
      'configSetResponse',
      { ...base, result: { status: 'maybe' } },
    ],
    [
      'batch with no messages',
      'batchEnvelope',
      { schema_version: 1, message_type: 800, batch_id: 'b1', batch_size: 1, messages: [] },
    ],
  ];

  it.each(cases)('%s', (_name, validator, payload) => {
    const clean = JSON.parse(JSON.stringify(payload));
    expect(validators[validator](clean).valid).toBe(false);
  });
});
