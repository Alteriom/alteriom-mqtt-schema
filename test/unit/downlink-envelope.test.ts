import { describe, expect, it } from 'vitest';
import { classifyAndValidate, validators } from '../../src/validators';

// v0.11.0: messages sent to a device (400, 404, 406) use the downlink
// envelope. firmware_version is optional there; everything else is as before.
const target = {
  schema_version: 1,
  device_id: 'ALT-441D64F804A0',
  device_type: 'gateway',
  timestamp: '2026-12-08T14:30:00Z',
};

const downlink: Array<[string, keyof typeof validators, Record<string, unknown>]> = [
  ['command (400)', 'command', { ...target, message_type: 400, event: 'command', command: 'restart' }],
  ['config get request (404)', 'configGetRequest', { ...target, message_type: 404 }],
  ['config set command (406)', 'configSetCommand', { ...target, message_type: 406, command: { config: { a: 1 } } }],
];

describe('downlink envelope', () => {
  it.each(downlink)('%s is valid without firmware_version', (_name, kind, payload) => {
    expect(validators[kind](payload)).toEqual({ valid: true });
    expect(classifyAndValidate(payload)).toEqual({ kind, result: { valid: true } });
  });

  it.each(downlink)('%s is still valid with firmware_version', (_name, kind, payload) => {
    expect(validators[kind]({ ...payload, firmware_version: 'backend 1.0.0' })).toEqual({ valid: true });
  });

  it.each(downlink)('%s still needs the rest of the envelope', (_name, kind, payload) => {
    for (const field of ['schema_version', 'device_id', 'device_type', 'timestamp']) {
      const broken: Record<string, unknown> = { ...payload };
      delete broken[field];
      expect(validators[kind](broken).valid, `without ${field}`).toBe(false);
    }
  });

  it.each(downlink)('%s still applies the envelope field rules', (_name, kind, payload) => {
    expect(validators[kind]({ ...payload, device_id: 'has/slash' }).valid).toBe(false);
    expect(validators[kind]({ ...payload, device_type: 'toaster' }).valid).toBe(false);
    expect(validators[kind]({ ...payload, timestamp: 'yesterday' }).valid).toBe(false);
    expect(validators[kind]({ ...payload, schema_version: 2 }).valid).toBe(false);
    expect(validators[kind]({ ...payload, firmware_version: '' }).valid).toBe(false);
    expect(
      validators[kind]({ ...payload, transport_metadata: { protocol: 'carrier-pigeon' } }).valid
    ).toBe(false);
  });

  const uplink: Array<[string, keyof typeof validators, Record<string, unknown>]> = [
    ['command response (401)', 'commandResponse', { ...target, message_type: 401, event: 'command_response', success: true }],
    ['config set response (403)', 'configSetResponse', { ...target, message_type: 403, status: 'ok' }],
    ['sensor data (200)', 'sensorData', { ...target, device_type: 'sensor', message_type: 200, sensors: {} }],
    ['gateway status (304)', 'gatewayStatus', { ...target, message_type: 304, status: 'online' }],
  ];

  it.each(uplink)('%s, sent by a device, still requires firmware_version', (_name, kind, payload) => {
    const result = validators[kind](payload);
    expect(result.valid).toBe(false);
    expect(result.errors?.join(' ')).toContain('firmware_version');
  });
});
