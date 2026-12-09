// Topic contract helpers (v0.11.0). The data lives in docs/mqtt_schema/topics.json,
// shipped as schemas/topics.json; these functions only wrap it.
import { topics_json } from './schema_data.js';

export type TopicDirection = 'up' | 'down';

export interface TopicChannelRule {
  /** Message type codes that may travel on the channel. */
  codes: readonly number[];
  /** Whether the channel exists on a gateway's node branch. */
  node: boolean;
}

export interface TopicContract {
  contract: string;
  contract_version: number;
  root: string;
  id_rule: string;
  layouts: Record<'device_up' | 'device_down' | 'node_up' | 'node_down', string>;
  filters: Record<
    'device_subscribe' | 'gateway_subscribe' | 'backend_subscribe' | 'backend_publish',
    readonly string[]
  >;
  channels: Record<TopicDirection, Record<string, TopicChannelRule>>;
  unrouted_codes: readonly number[];
}

/** The topic contract, as shipped in schemas/topics.json. */
export const topicContract = topics_json as unknown as TopicContract;

export interface TopicParts {
  /** The device that holds the broker session: the first ID in the topic. */
  device: string;
  /** The mesh sensor a gateway relays for, on a node branch. */
  node?: string;
  direction: TopicDirection;
  channel: string;
}

export type TopicCheckFailure =
  | 'bad_topic'
  | 'not_an_object'
  | 'device_mismatch'
  | 'missing_message_type'
  | 'unrouted_code'
  | 'wrong_channel';

export type TopicCheckResult =
  | { ok: true; topic: TopicParts; code: number }
  | { ok: false; reason: TopicCheckFailure; topic?: TopicParts };

const ID_RULE = new RegExp(topicContract.id_rule);
const ROOT_LEVELS = topicContract.root.split('/');

function channelRule(direction: TopicDirection, channel: string): TopicChannelRule | undefined {
  const channels = topicContract.channels[direction];
  return Object.prototype.hasOwnProperty.call(channels, channel) ? channels[channel] : undefined;
}

function isValidParts(parts: TopicParts): boolean {
  if (parts.direction !== 'up' && parts.direction !== 'down') return false;
  if (typeof parts.device !== 'string' || !ID_RULE.test(parts.device)) return false;
  if (parts.node !== undefined && (typeof parts.node !== 'string' || !ID_RULE.test(parts.node)))
    return false;
  const rule = channelRule(parts.direction, parts.channel);
  if (!rule) return false;
  return parts.node === undefined || rule.node;
}

/** Build a topic. Throws on an ID, channel or branch the contract does not allow. */
export function buildTopic(parts: TopicParts): string {
  if (!isValidParts(parts)) {
    throw new Error(`Not a valid Alteriom topic: ${JSON.stringify(parts)}`);
  }
  const branch = parts.node === undefined ? [] : ['node', parts.node];
  return [...ROOT_LEVELS, 'd', parts.device, ...branch, parts.direction, parts.channel].join('/');
}

/** Read a topic. Returns null for anything outside the contract. */
export function parseTopic(topic: string): TopicParts | null {
  if (typeof topic !== 'string') return null;
  const levels = topic.split('/');
  const rootLength = ROOT_LEVELS.length;
  if (ROOT_LEVELS.some((level, i) => levels[i] !== level)) return null;
  if (levels[rootLength] !== 'd') return null;
  const rest = levels.slice(rootLength + 1);
  let parts: TopicParts;
  if (rest.length === 3) {
    parts = { device: rest[0], direction: rest[1] as TopicDirection, channel: rest[2] };
  } else if (rest.length === 5 && rest[1] === 'node') {
    parts = {
      device: rest[0],
      node: rest[2],
      direction: rest[3] as TopicDirection,
      channel: rest[4],
    };
  } else {
    return null;
  }
  return isValidParts(parts) ? parts : null;
}

/** The direction and channel a message type code travels on, if it has one. */
export function channelForCode(
  code: number
): { direction: TopicDirection; channel: string } | undefined {
  for (const direction of ['up', 'down'] as const) {
    const channels = topicContract.channels[direction];
    for (const channel of Object.keys(channels)) {
      if (channels[channel].codes.includes(code)) return { direction, channel };
    }
  }
  return undefined;
}

/**
 * Check a payload against the topic it arrived on, or is about to be sent on.
 *
 * The topic says who is speaking: `device_id` in the payload must be the device
 * in the topic, or the node on a node branch. The payload must carry a
 * `message_type`, and that code must belong to the topic's channel. This does
 * not validate the payload itself; use `classifyAndValidate` for that.
 */
export function checkTopic(topic: string, payload: unknown): TopicCheckResult {
  const parts = parseTopic(topic);
  if (!parts) return { ok: false, reason: 'bad_topic' };
  if (!payload || typeof payload !== 'object' || Array.isArray(payload))
    return { ok: false, reason: 'not_an_object', topic: parts };
  const message = payload as Record<string, unknown>;
  const speaker = parts.node === undefined ? parts.device : parts.node;
  if (message.device_id !== speaker) return { ok: false, reason: 'device_mismatch', topic: parts };
  const code = message.message_type;
  if (typeof code !== 'number') return { ok: false, reason: 'missing_message_type', topic: parts };
  const home = channelForCode(code);
  if (!home) return { ok: false, reason: 'unrouted_code', topic: parts };
  if (home.direction !== parts.direction || home.channel !== parts.channel)
    return { ok: false, reason: 'wrong_channel', topic: parts };
  return { ok: true, topic: parts, code };
}

/** The topic filters a device subscribes to; a gateway also listens for its nodes. */
export function deviceSubscriptions(deviceId: string, isGateway = false): string[] {
  if (!ID_RULE.test(deviceId)) throw new Error(`Not a valid device ID: ${deviceId}`);
  const filters = isGateway
    ? topicContract.filters.gateway_subscribe
    : topicContract.filters.device_subscribe;
  return filters.map((filter) => filter.replace('{device}', deviceId));
}
