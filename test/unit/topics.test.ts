import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildTopic,
  channelForCode,
  checkTopic,
  deviceSubscriptions,
  parseTopic,
  topicContract,
} from '../../src/topics';

const contractFile = JSON.parse(
  readFileSync(resolve(process.cwd(), 'docs/mqtt_schema/topics.json'), 'utf8')
);
const envelope = JSON.parse(
  readFileSync(resolve(process.cwd(), 'docs/mqtt_schema/envelope.schema.json'), 'utf8')
);

describe('topic contract data', () => {
  it('is the file in docs/mqtt_schema', () => {
    expect(topicContract).toEqual(contractFile);
  });

  it('gives every envelope code exactly one home: a channel or the unrouted list', () => {
    const routed: number[] = [];
    for (const direction of ['up', 'down'] as const) {
      for (const rule of Object.values(topicContract.channels[direction])) {
        routed.push(...rule.codes);
      }
    }
    const all = [...routed, ...topicContract.unrouted_codes].sort((a, b) => a - b);
    expect(all).toEqual([...envelope.properties.message_type.enum].sort((a: number, b: number) => a - b));
    expect(new Set(all).size).toBe(all.length);
  });

  it('keeps every layout and filter under the root', () => {
    const strings = [
      ...Object.values(topicContract.layouts),
      ...Object.values(topicContract.filters).flat(),
    ];
    for (const s of strings) expect(s.startsWith(`${topicContract.root}/d/`)).toBe(true);
  });
});

describe('buildTopic and parseTopic', () => {
  const cases: Array<[Parameters<typeof buildTopic>[0], string]> = [
    [{ device: 'ALT-441D64F804A0', direction: 'up', channel: 'data' }, 'alteriom/v1/d/ALT-441D64F804A0/up/data'],
    [{ device: 'ALT-441D64F804A0', direction: 'down', channel: 'cmd' }, 'alteriom/v1/d/ALT-441D64F804A0/down/cmd'],
    [
      { device: 'ALT-441D64F804A0', node: 'ALT-112233445566', direction: 'up', channel: 'heartbeat' },
      'alteriom/v1/d/ALT-441D64F804A0/node/ALT-112233445566/up/heartbeat',
    ],
    [
      { device: 'ALT-441D64F804A0', node: 'ALT-112233445566', direction: 'down', channel: 'cmd' },
      'alteriom/v1/d/ALT-441D64F804A0/node/ALT-112233445566/down/cmd',
    ],
  ];

  it.each(cases)('round-trips %j', (parts, topic) => {
    expect(buildTopic(parts)).toBe(topic);
    expect(parseTopic(topic)).toEqual(parts);
  });

  const refusedParts: Array<[string, Parameters<typeof buildTopic>[0]]> = [
    ['an ID with a slash', { device: 'a/b', direction: 'up', channel: 'data' }],
    ['an ID with a wildcard', { device: '+', direction: 'up', channel: 'data' }],
    ['an empty ID', { device: '', direction: 'up', channel: 'data' }],
    ['an ID of 65 characters', { device: 'A'.repeat(65), direction: 'up', channel: 'data' }],
    ['an unknown channel', { device: 'GW1', direction: 'up', channel: 'telemetry' }],
    ['an up channel sent down', { device: 'GW1', direction: 'down', channel: 'data' }],
    ['a down channel sent up', { device: 'GW1', direction: 'up', channel: 'cmd' }],
    ['mesh on a node branch', { device: 'GW1', node: 'SN1', direction: 'up', channel: 'mesh' }],
    ['a node ID with a hash', { device: 'GW1', node: '#', direction: 'up', channel: 'data' }],
    ['an inherited property as channel', { device: 'GW1', direction: 'up', channel: 'constructor' }],
  ];

  it.each(refusedParts)('buildTopic refuses %s', (_name, parts) => {
    expect(() => buildTopic(parts)).toThrow();
  });

  const refusedTopics = [
    '',
    'alteriom/v1',
    'alteriom/v2/d/GW1/up/data',
    'alteriom/v1/x/GW1/up/data',
    'alteriom/v1/d/GW1/up',
    'alteriom/v1/d/GW1/up/data/extra',
    'alteriom/v1/d/GW1/sideways/data',
    'alteriom/v1/d/GW1/up/telemetry',
    'alteriom/v1/d/+/up/data',
    'alteriom/v1/d/GW1/up/#',
    'alteriom/v1/d/GW1/node/SN1/up/mesh',
    'alteriom/v1/d/GW1/nodes/SN1/up/data',
    'alteriom/v1/d/GW1/node//up/data',
    'alteriom/v1/d/GW 1/up/data',
    '/alteriom/v1/d/GW1/up/data',
    'alteriom/nodes/SN1/data',
    'alteriom/gateways/GW1/commands',
  ];

  it.each(refusedTopics)('parseTopic refuses %j', (topic) => {
    expect(parseTopic(topic)).toBeNull();
  });
});

describe('channelForCode', () => {
  it.each([
    [200, 'up', 'data'],
    [304, 'up', 'status'],
    [405, 'up', 'resp'],
    [500, 'up', 'fw'],
    [614, 'up', 'mesh'],
    [400, 'down', 'cmd'],
    [406, 'down', 'cmd'],
  ])('routes %i to %s/%s', (code, direction, channel) => {
    expect(channelForCode(code)).toEqual({ direction, channel });
  });

  it.each([300, 301, 402, 700, 800, 810, 999])('has no channel for %i', (code) => {
    expect(channelForCode(code)).toBeUndefined();
  });
});

describe('checkTopic', () => {
  const gateway = 'ALT-441D64F804A0';
  const sensor = 'ALT-112233445566';

  it('accepts a device speaking on its own branch', () => {
    const result = checkTopic(`alteriom/v1/d/${gateway}/up/data`, { device_id: gateway, message_type: 302 });
    expect(result).toEqual({
      ok: true,
      code: 302,
      topic: { device: gateway, direction: 'up', channel: 'data' },
    });
  });

  it('accepts a relayed sensor: the payload names the node, not the gateway', () => {
    const result = checkTopic(`alteriom/v1/d/${gateway}/node/${sensor}/up/data`, {
      device_id: sensor,
      message_type: 200,
    });
    expect(result.ok).toBe(true);
  });

  it('accepts a command addressed to the device in the topic', () => {
    expect(checkTopic(`alteriom/v1/d/${gateway}/down/cmd`, { device_id: gateway, message_type: 400 }).ok).toBe(true);
  });

  const refused: Array<[string, string, unknown, string]> = [
    ['an old topic', 'alteriom/nodes/SN1/data', { device_id: 'SN1', message_type: 200 }, 'bad_topic'],
    ['a payload that is not an object', `alteriom/v1/d/${gateway}/up/data`, 'x', 'not_an_object'],
    ['an array payload', `alteriom/v1/d/${gateway}/up/data`, [], 'not_an_object'],
    ['a payload naming another device', `alteriom/v1/d/${gateway}/up/data`, { device_id: sensor, message_type: 302 }, 'device_mismatch'],
    ['a payload with no device_id', `alteriom/v1/d/${gateway}/up/data`, { message_type: 302 }, 'device_mismatch'],
    ['a gateway speaking as itself on a node branch', `alteriom/v1/d/${gateway}/node/${sensor}/up/data`, { device_id: gateway, message_type: 200 }, 'device_mismatch'],
    ['a payload with no message_type', `alteriom/v1/d/${gateway}/up/data`, { device_id: gateway }, 'missing_message_type'],
    ['a message_type sent as text', `alteriom/v1/d/${gateway}/up/data`, { device_id: gateway, message_type: '302' }, 'missing_message_type'],
    ['a code with no channel', `alteriom/v1/d/${gateway}/up/data`, { device_id: gateway, message_type: 402 }, 'unrouted_code'],
    ['a legacy code', `alteriom/v1/d/${gateway}/up/info`, { device_id: gateway, message_type: 300 }, 'unrouted_code'],
    ['a command on a data channel', `alteriom/v1/d/${gateway}/up/data`, { device_id: gateway, message_type: 400 }, 'wrong_channel'],
    ['data on the command channel', `alteriom/v1/d/${gateway}/down/cmd`, { device_id: gateway, message_type: 200 }, 'wrong_channel'],
    ['status on the data channel', `alteriom/v1/d/${gateway}/up/data`, { device_id: gateway, message_type: 304 }, 'wrong_channel'],
  ];

  it.each(refused)('refuses %s', (_name, topic, payload, reason) => {
    const result = checkTopic(topic, payload);
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.reason).toBe(reason);
  });

  it('never reads an organization from the payload', () => {
    const result = checkTopic(`alteriom/v1/d/${gateway}/up/data`, {
      device_id: gateway,
      message_type: 302,
      organization_id: 42,
    });
    expect(result).not.toHaveProperty('organization_id');
    expect(JSON.stringify(result)).not.toContain('42');
  });
});

describe('deviceSubscriptions', () => {
  it('gives a sensor only its own down branch', () => {
    expect(deviceSubscriptions('SN1')).toEqual(['alteriom/v1/d/SN1/down/#']);
  });

  it('gives a gateway its own down branch and its nodes', () => {
    expect(deviceSubscriptions('GW1', true)).toEqual([
      'alteriom/v1/d/GW1/down/#',
      'alteriom/v1/d/GW1/node/+/down/#',
    ]);
  });

  it('refuses a wildcard as device ID', () => {
    expect(() => deviceSubscriptions('+')).toThrow();
    expect(() => deviceSubscriptions('#', true)).toThrow();
  });
});
