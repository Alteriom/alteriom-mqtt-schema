# @alteriom/mqtt-schema

[![npm version](https://img.shields.io/npm/v/@alteriom/mqtt-schema.svg)](https://www.npmjs.com/package/@alteriom/mqtt-schema)
[![Schema Verify](https://github.com/Alteriom/alteriom-mqtt-schema/actions/workflows/schema-verify.yml/badge.svg)](https://github.com/Alteriom/alteriom-mqtt-schema/actions/workflows/schema-verify.yml)
[![license](https://img.shields.io/npm/l/@alteriom/mqtt-schema.svg)](LICENSE)

The MQTT v1 message contract shared by Alteriom firmware and backend services: JSON Schemas, TypeScript types, and ready-to-use [Ajv](https://ajv.js.org/) validators with a message classifier.

Every message an Alteriom device publishes (telemetry, heartbeats, status, configuration, OTA progress, mesh and bridge events) has a schema here. Firmware builds payloads to match them, and services validate what they receive against them, so both sides agree on the wire format.

- **Schemas**: JSON Schema draft 2020-12, one file per message type, embedded in the package (no file I/O at runtime) and also shipped as plain JSON.
- **Validators**: precompiled Ajv validators that return `{ valid, errors }`.
- **Classifier**: picks the right validator from a payload's `message_type` code, or from its shape when the code is missing.
- **Types**: TypeScript interfaces, type guards and the `MessageTypeCodes` table.
- **Builds**: CommonJS and ESM, with type declarations.

## Install

```bash
npm install @alteriom/mqtt-schema
```

`ajv` and `ajv-formats` are installed with the package. Node.js 20 or later is recommended; CI tests Node 20 and 22.

## Quick start

### Validate a known message type

```ts
import { validators } from '@alteriom/mqtt-schema';

const payload = {
  schema_version: 1,
  message_type: 200,
  device_id: 'SN789',
  device_type: 'sensor',
  timestamp: '2026-12-07T12:00:00Z',
  firmware_version: 'SN 2.4.1',
  sensors: { temperature: { value: 22.5, unit: 'C' } },
};

const result = validators.sensorData(payload);
if (!result.valid) {
  console.error(result.errors); // e.g. ["/sensors must be object"]
}
```

`validateMessage('sensorData', payload)` does the same with the validator name as an argument.

### Validate a message whose type you don't know

```ts
import { classifyAndValidate } from '@alteriom/mqtt-schema';

const { kind, result } = classifyAndValidate(JSON.parse(mqttMessage));
// kind: 'sensorData', 'gatewayMetrics', 'bridgeStatus', ...
```

When the payload carries a known `message_type`, that code decides the validator. Legacy gateway codes 300 and 301 are translated to 305 and 306. Without a code, the classifier falls back to heuristics on the payload's fields (`event`, `device_type`, `sensors`, `metrics`, `status` and others). **Publish `message_type` on every message**: the heuristics are a compatibility path and can pick the wrong schema for unusual payloads.

### Use the types

```ts
import {
  MessageTypeCodes,
  type SensorDataMessage,
  isSensorDataMessage,
} from '@alteriom/mqtt-schema';

if (isSensorDataMessage(msg)) {
  const t = msg.sensors.temperature?.value;
}

msg.message_type === MessageTypeCodes.SENSOR_DATA; // 200
```

The type guards check a message's shape only; use the validators for full schema validation.

## Message types

Every message includes the base envelope. `message_type` is optional but recommended.

| Code | Validator | Message |
|---|---|---|
| 101 | `deviceData` | Telemetry from any device role (unified) |
| 102 | `deviceHeartbeat` | Heartbeat (unified) |
| 103 | `deviceStatus` | Status change (unified) |
| 104 | `deviceInfo` | Identity and capabilities (unified) |
| 105 | `deviceMetrics` | Health metrics (unified) |
| 200 | `sensorData` | Sensor telemetry |
| 201 | `sensorHeartbeat` | Sensor heartbeat (`firmware_version` optional) |
| 202 | `sensorStatus` | Sensor status |
| 203 | `sensorInfo` | Sensor identity and capabilities |
| 204 | `sensorMetrics` | Sensor health metrics |
| 302 | `gatewayData` | Gateway telemetry |
| 303 | `gatewayHeartbeat` | Gateway heartbeat |
| 304 | `gatewayStatus` | Gateway status |
| 305 | `gatewayInfo` | Gateway identity (legacy code 300) |
| 306 | `gatewayMetrics` | Gateway health metrics (legacy code 301) |
| 400 | `command` | Command to a device |
| 401 | `commandResponse` | Device response to a command |
| 402 | `controlResponse` | Legacy control response |
| 403 | `configSetResponse` | Device response to a configuration change |
| 404 | `configGetRequest` | Request a device's configuration |
| 405 | `configGetResponse` | A device's current configuration |
| 406 | `configSetCommand` | Change a device's configuration |
| 500 | `firmwareStatus` | OTA update progress |
| 600 | `meshNodeList` | Mesh node list |
| 601 | `meshTopology` | Mesh topology |
| 602 | `meshAlert` | Mesh alerts |
| 603 | `meshBridge` | Native mesh protocol message bridged to MQTT |
| 604 | `meshStatus` | Mesh status |
| 605 | `meshMetrics` | Mesh performance metrics |
| 610 | `bridgeStatus` | Bridge health broadcast |
| 611 | `bridgeElection` | Bridge election candidacy |
| 612 | `bridgeTakeover` | Bridge role takeover |
| 613 | `bridgeCoordination` | Multi-bridge coordination |
| 614 | `timeSyncNtp` | NTP time distribution from a bridge |
| 700 | `deviceConfig` | Configuration snapshot, update or request |
| 800 | `batchEnvelope` | Batch of messages |
| 810 | `compressedEnvelope` | Compressed message or batch |

[docs/SCHEMA_MAP.md](docs/SCHEMA_MAP.md) maps each code to its schema file. A code is a wire contract with the firmware: it is never reused or moved without a major version.

## The envelope

Required on every message a device sends, except heartbeats (201) and the batch and compressed containers (800, 810):

| Field | Rule |
|---|---|
| `schema_version` | `1` |
| `device_id` | 1 to 64 characters: letters, digits, `_`, `-` |
| `device_type` | `sensor`, `gateway`, `bridge` or `hybrid` |
| `timestamp` | ISO 8601 date-time with a time zone |
| `firmware_version` | 1 to 40 characters |

Messages sent to a device (400, 404, 406) may omit `firmware_version`, since the sender is not a device; there `device_id` and `device_type` name the device the message is for.

Optional: `message_type`, `hardware_version`, `location` (latitude, longitude, altitude, accuracy, zone), `environment` (deployment type, power source) and `transport_metadata`.

`transport_metadata` records how a message travelled: `protocol` (`mqtt`, `http`, `https`, `lora`, `painlessmesh`, `serial`, `ble`), a `correlation_id`, and HTTP or MQTT details. Never put credentials in `transport_metadata.http.headers`. See the [HTTP transport guide](docs/HTTP_TRANSPORT_GUIDE.md).

Schemas allow properties they don't define, so a newer producer can add optional fields without breaking older consumers. The full rules, including ranges and forbidden alias keys, are in [validation_rules.md](docs/mqtt_schema/validation_rules.md).

## Topics

The topic layout is part of the contract. It is data, `schemas/topics.json`, with helpers around it:

```
alteriom/v1/d/<device>/up/<channel>                  device to backend
alteriom/v1/d/<device>/down/<channel>                backend to device
alteriom/v1/d/<gateway>/node/<sensor>/up/<channel>   a mesh sensor, relayed by its gateway
```

```ts
import { buildTopic, parseTopic, checkTopic, channelForCode } from '@alteriom/mqtt-schema';

buildTopic({ device: 'ALT-441D64F804A0', direction: 'up', channel: 'data' });
// 'alteriom/v1/d/ALT-441D64F804A0/up/data'

channelForCode(406); // { direction: 'down', channel: 'cmd' }

const check = checkTopic(topic, payload);
if (!check.ok) drop(check.reason); // 'device_mismatch', 'wrong_channel', ...
```

| Direction | Channel | Codes |
|---|---|---|
| up | `status` | 103, 202, 304 |
| up | `info` | 104, 203, 305 |
| up | `data` | 101, 200, 302 |
| up | `heartbeat` | 102, 201, 303 |
| up | `metrics` | 105, 204, 306 |
| up | `resp` | 401, 403, 405 |
| up | `fw` | 500 |
| up | `mesh` | 600 to 605, 610 to 614 (not on a `node` branch) |
| down | `cmd` | 400, 404, 406 |

`checkTopic` is where a consumer learns who is speaking: the first ID in the topic is the device the broker authenticated, and the payload's `device_id` must agree with it. It requires `message_type`, and the code must belong to the channel. It does not validate the payload; call `classifyAndValidate` as well. Firmware and non-JavaScript services read `schemas/topics.json` directly.

`schemas/provisioning/claim_code_vectors.json` holds the test vectors for the device claim code, for the firmware and the backend to prove their implementations against. The rules for both are in [validation_rules.md](docs/mqtt_schema/validation_rules.md).

## Configuration

Codes 404 (read), 405 (report), 406 (change) and 403 (result) carry a device's settings. Which settings exist is data too: `schemas/config_catalog.json` lists every section and setting with its type, limits and unit, whether the platform may change it and from which edition of the catalogue, and whether it is a secret that never leaves the board.

```ts
import { configCatalog, configSection, checkConfigChange } from '@alteriom/mqtt-schema';

configSection('sensors')?.settings.read_interval_ms; // { type: 'integer', minimum: 1000, ... }

// What a device of that role and edition answers to a 406, before it is sent:
checkConfigChange('sensors', { read_interval_ms: 500 }, { catalogVersion: 1, role: 'sensor' });
// { ok: false, errorCode: 'CONFIG_REFUSED', rejected: { read_interval_ms: 'out_of_range' } }
```

`catalogVersion` is the `metadata.catalog_version` of the device's reports; pass `current` (the section as last reported) so rules between two settings are judged. The message schemas do not enforce the catalogue: a report from a newer firmware stays valid. `schemas/config_catalog_vectors.json` holds check cases with the expected answer, for the firmware and the backend to prove their own checks against. The rules are in [validation_rules.md](docs/mqtt_schema/validation_rules.md), "Configuration and the settings catalogue".

## Raw schemas and the OTA manifest

The JSON files are published under `schemas/` for other tooling:

```ts
import envelope from '@alteriom/mqtt-schema/schemas/envelope.schema.json';
```

The OTA firmware manifest has its own schema and types:

```ts
import otaManifestSchema from '@alteriom/mqtt-schema/ota-manifest';
import type { OtaManifest } from '@alteriom/mqtt-schema/types/ota-manifest';
```

See [docs/OTA_MANIFEST.md](docs/OTA_MANIFEST.md) for the rich and minimal manifest formats.

## API

| Export | What it does |
|---|---|
| `validators.<name>(data)` | Validates against one schema; returns `{ valid: boolean, errors?: string[] }` |
| `validateMessage(name, data)` | Same, with the validator name as an argument |
| `classifyAndValidate(data)` | Picks the validator, validates, returns `{ kind, result }` |
| `ValidatorName` | Union of the validator names |
| `MessageTypeCodes`, `LEGACY_CODE_MAP` | Code table and legacy code translation |
| `buildTopic`, `parseTopic`, `channelForCode`, `checkTopic`, `deviceSubscriptions`, `topicContract` | The topic contract (also at `@alteriom/mqtt-schema/topics`) |
| `configCatalog`, `configSection`, `checkConfigChange`, `isConfigSettingWritable` | The settings catalogue (also at `@alteriom/mqtt-schema/config`) |
| `*Message` interfaces, `AnyMqttV1Message` | Message types |
| `is*Message(msg)` | Shape-only type guards |

Each error string is the failing JSON Pointer path followed by Ajv's message. Validators are compiled once, when the module loads.

## Versioning

- `schema_version` in the payload changes only for a breaking wire change. It is `1`.
- The npm version follows semver. A patch changes tooling or documentation, a minor adds optional fields, enum values or message types, and a major breaks a payload that validates today.

Changes are listed in [CHANGELOG.md](CHANGELOG.md), and per schema in [docs/mqtt_schema/CHANGELOG.md](docs/mqtt_schema/CHANGELOG.md).

## Documentation

- [docs/mqtt_schema/README.md](docs/mqtt_schema/README.md): the schema set and its fixtures
- [docs/SCHEMA_MAP.md](docs/SCHEMA_MAP.md): codes, files and purposes
- [docs/HTTP_TRANSPORT_GUIDE.md](docs/HTTP_TRANSPORT_GUIDE.md): sending these messages over HTTP
- [docs/PAINLESSMESH_INTEGRATION.md](docs/PAINLESSMESH_INTEGRATION.md): mesh and bridge messages
- [docs/SCHEMA_EXTENSIBILITY_GUIDE.md](docs/SCHEMA_EXTENSIBILITY_GUIDE.md): adding fields and deprecating safely
- [docs/mqtt_schema/examples/](docs/mqtt_schema/examples/): example payloads, edge cases and anti-patterns

## Contributing

The schemas in `docs/mqtt_schema/` are the source of truth; the build copies them into the package.

```bash
npm ci
npm run build
npm test            # unit tests and fixtures
npm run verify:all  # schema sync, release integrity, tests
```

A schema change needs a fixture, a changelog entry in both changelogs and a matching update to `types.ts`. See [CONTRIBUTING.md](CONTRIBUTING.md), [DEVELOPMENT.md](DEVELOPMENT.md) and [TESTING.md](TESTING.md).

Releases follow [PUBLISH_CHECKLIST.md](PUBLISH_CHECKLIST.md): merging a pull request titled `release: mqtt-schema vX.Y.Z` tags the version and publishes it to npm and GitHub Packages.

## Security

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md), not in a public issue.

## License

[MIT](LICENSE)
