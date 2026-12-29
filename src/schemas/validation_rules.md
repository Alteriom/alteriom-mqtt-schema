# Validation Rules (Operational Layer)

This file captures dynamic / contextual validation that is OUTSIDE pure structural JSON Schema constraints.

## Timing & Rate
- Future timestamp drift: reject if > 5s ahead of server reference.
- Heartbeat interval recommended 30s; backend may rate-limit <10s.
- Sensor data soft min 30s unless negotiated high-frequency mode.

## Heartbeat Firmware Version Exception
- Only heartbeat topic may omit `firmware_version` when unchanged.
- All other topics require the field.

## Downlink Envelope (v0.11.0+)
- Messages sent to a device (400 command, 404 config get request, 406 config set command) use `envelope.schema.json#/$defs/downlink_envelope`: the same fields and rules as the base envelope, with `firmware_version` optional, because the sender is not a device.
- In a downlink message, `device_id` and `device_type` name the device the message is for.
- Every message a device sends still requires `firmware_version` (heartbeat exception above).

## Topic Contract (v0.11.0+)
- `topics.json` is the source for every topic string: the layouts, the channels and the codes each channel carries. `src/topics.ts` wraps it.
- Layouts: `alteriom/v1/d/<device>/up/<channel>` (device to backend), `alteriom/v1/d/<device>/down/<channel>` (backend to device), and for a mesh sensor relayed by its gateway `alteriom/v1/d/<gateway>/node/<sensor>/up|down/<channel>`.
- The first ID in a topic is the device that holds the broker session. A consumer takes identity and tenancy from the topic, never from the payload.
- `device_id` in the payload must equal the device in the topic, or the sensor on a `node` branch. Otherwise drop.
- A message on these topics must carry `message_type`, and the code must belong to the topic's channel. Otherwise drop.
- Codes in `unrouted_codes` (legacy 300 and 301, deprecated 402, 700, and the 800 and 810 containers) have no channel and cannot travel on these topics.
- The `mesh` channel does not exist on a `node` branch.
- Nothing is published retained. A device subscribes only to the filters in `filters.device_subscribe` (a gateway: `filters.gateway_subscribe`).
- `checkTopic(topic, payload)` applies the payload rules above; it does not validate the payload against its schema.

## Claim Code (v0.11.0+)
- `provisioning/claim_code_vectors.json` holds the test vectors a firmware and a backend implementation must both reproduce. The package ships no implementation.
- Code = first 40 bits of HMAC-SHA256(key: the 32-byte device secret, message: ASCII `alteriom-claim-v1` followed by the epoch as a 4-byte big-endian unsigned integer), written as 8 Crockford Base32 characters and shown as `XXXX-XXXX`.
- A typed code is normalised before comparison: upper-cased, spaces and hyphens removed, `I` and `L` read as `1`, `O` read as `0`. `U` is rejected.

## Forbidden / Drop Conditions
| Reason | Condition |
|--------|----------|
| missing_fields | Required base fields absent (heartbeat firmware exception applied). |
| invalid_timestamp | Non-ISO 8601 / unparseable timestamp. |
| deprecated_keys | Usage of forbidden alias keys (f, fw, ver, version, u, up, rssi). |
| invalid_sensor_entry | Sensor object missing `value` key. |
| future_drift | Timestamp too far in future (>5s). |
| out_of_range | battery_level not 0-100 OR quality_score not 0-1. |
| invalid_numeric | Non-numeric where numeric expected. |
| spec_violation | Generic fallback after failed internal validation. |

## Sensor Object Semantics
- `value` REQUIRED.
- `unit`, `raw_value`, `calibrated_value`, `quality_score`, `name`, `location`, `additional_data` OPTIONAL.
- If `quality_score` present must be 0.0–1.0 inclusive.
- **NEW (v0.6.0)**: `timestamp`, `accuracy`, `last_calibration`, `error_margin_pct`, `operational_range` OPTIONAL.
- If `error_margin_pct` present must be 0–100.
- If `operational_range` present, must have both `min` and `max` properties.
- Per-sensor `timestamp` allows tracking individual sensor reading times (useful for async multi-sensor polling).

## Location & Environment (v0.6.0)
- `location` object OPTIONAL at envelope level (applies to entire device).
- `latitude` must be -90 to 90, `longitude` must be -180 to 180.
- `accuracy_m` must be >= 0 (position accuracy in meters).
- `zone` is a logical identifier (e.g., warehouse_A, floor_2).
- `environment.deployment_type` must be one of: indoor, outdoor, mobile, mixed.
- `environment.power_source` must be one of: battery, mains, solar, mixed, other.

## Metrics Constraints
- Gateway metrics MUST appear under `metrics` (never at top-level).
- Required minimal metric: `uptime_s`.
- **NEW (v0.6.0)**: Enhanced metrics available: `storage_usage_pct`, `storage_total_mb`, `storage_free_mb`, `network_rx_kbps`, `network_tx_kbps`, `active_connections`, `error_count_24h`, `warning_count_24h`, `restart_count`, `last_restart_reason`.
- All percentage metrics must be 0–100.
- All count metrics must be >= 0.

## Firmware Update Status
- `status` must be one of: pending, downloading, flashing, verifying, rebooting, completed, failed, rolled_back, rollback_pending, rollback_failed.
- `progress_pct` (if present) must be 0–100.
- **NEW (OTA Enhancement)**: 
  - `retry_count` must be >= 0 (tracks update retry attempts).
  - `download_speed_kbps`, `bytes_downloaded`, `bytes_total`, `eta_seconds` must be >= 0.
  - `battery_level_pct` must be 0-100 (critical for battery-powered devices).
  - `error_code` provides machine-readable error classification (e.g., VERIFY_CHECKSUM_MISMATCH).
  - `update_type` must be one of: full, delta, patch.
  - `signature_verified` and `checksum_verified` booleans indicate security verification status.
  - `rollback_available` indicates whether automatic rollback is supported.
  - `previous_version` stores the version to rollback to if update fails.

## Message Type Codes (v0.7.2+)
- `message_type` field is OPTIONAL in the schemas, and REQUIRED on the v1 topics (see Topic Contract).
- When present, must be one of the codes in the `message_type` enum of `envelope.schema.json`; each code maps to one validator in `MESSAGE_TYPE_MAP` (`src/validators.ts`). The codes are 101-105 (unified device, v0.8.0), 200-204 (sensor), 302-306 (gateway), 400-403 (command and control; 403 since v0.8.1), 500 (firmware), 600-605 (mesh), 610-614 (bridge management and time sync, v0.8.0), 700 (device config), 800 and 810 (batch and compressed envelopes).
- **BREAKING (v0.8.0)**: gateway_info moved from 300 to 305 and gateway_metrics from 301 to 306. The envelope still accepts the legacy codes 300 and 301, and the classifier translates them to 305 and 306.
- Message structure must match the declared type code (validation enforced).
- When absent, message classification uses heuristic matching (backward compatible).
- Type code mismatch (e.g., type 200 but structure is gateway) results in validation failure.

## Mesh Bridge Messages (v0.7.1+)
- New message type for MQTT-to-mesh protocol bridging (`event: "mesh_bridge"`).
- Must include `mesh_protocol` (painlessMesh, esp-now, ble-mesh, thread, zigbee, lora).
- Must include `mesh_message` object with at minimum `from_node_id` and `to_node_id`.
- Node IDs can be integer (uint32 for painlessMesh) or string format.
- RSSI must be -200 to 0 dBm if present.
- Hop count must be >= 0 if present.
- `raw_payload` should be base64 or hex encoded if present.
- `payload_decoded` should be valid MQTT v1 message if present.

## Device Configuration Messages (v0.7.1+)
- New message type for device configuration management (`event: "config_snapshot"`, `"config_update"`, or `"config_request"`).
- Must include `configuration` object with device configuration parameters.
- Configuration parameters are all OPTIONAL (device-dependent).
- **Intervals**: `sampling_interval_ms` and `reporting_interval_ms` must be 1000-86400000 (1s to 24h).
- **Power modes**: Must be one of: normal, low_power, ultra_low_power, always_on.
- **Transmission modes**: Must be one of: wifi, mesh, mixed, cellular.
- **Log levels**: Must be one of: debug, info, warn, error, none.
- **OTA update channels**: Must be one of: stable, beta, dev.
- **Network config**: 
  - `wifi_channel` must be 1-14.
  - `mesh_port` and `mqtt_port` must be 1024-65535.
  - `mqtt_broker` and `ntp_server` should be valid hostnames.
- **Alert thresholds**: Each threshold object may have `min`, `max`, and `enabled` properties.
- **Calibration offsets**: Values are numeric offsets per sensor.
- **Metadata**: 
  - `config_version` is a semantic version string.
  - `last_modified` must be ISO 8601 timestamp.
  - `validation_errors` array contains objects with `field` and `error` properties.

## Configuration and the settings catalogue (v0.13.0+)
Codes 404 (read), 405 (report), 406 (change) and 403 (result). `config_catalog.json` lists every section and setting, its type and limits, and whether the platform may change it; `config_catalog.schema.json` is its shape and `src/config.ts` wraps it. The message schemas stay open: they do not enforce the catalogue, so a report from a newer firmware is still valid. Code 700 above is an older vocabulary on no topic.

What a sender and a receiver do:
- **One section per message.** A 405 carries one section. A 406 names one catalogue section in `command.section`; `all`, a missing section, or a section that is not of the device's role is refused with `UNKNOWN_SECTION`. An answer to a 404 for several sections is several 405 messages with the same `correlation_id`, numbered by `metadata.part` of `metadata.parts`.
- **Reports, asked or not.** A device sends a 405 in answer to a 404, with its `correlation_id`, and without one when it starts, joins, or was changed at the board. A 405 carries every setting of its section that the build stores, whatever `include_defaults` says.
- **The device says its edition.** Every 405 from a catalogue firmware carries `metadata.catalog_version`. A setting is offered for change only when it has `writable_since` at or below that edition and no `access: device`.
- **All or nothing.** A device applies every value of a 406 or none. One refused value makes `result.status` `rejected` with `error_code` `CONFIG_REFUSED` and every refused setting in `rejected_config`; `partial` is not used. With `validate_only` the answer is the same and nothing is applied.
- **Secrets.** A setting marked `secret` is reported as `null` when a value is stored and `""` when none is, and never echoed in `applied_config`.
- **Words, not numbers.** An `enum` setting travels as one of the catalogue's words.
- **A request that cannot be served.** A read is answered by a 405 with an empty `configuration` and `error_code`: `UNKNOWN_SECTION`, or `SENSOR_UNREACHABLE` from a gateway that cannot reach its sensor. A change is answered by a 403 with `UNKNOWN_SECTION` (`status` `rejected`) or `SENSOR_UNREACHABLE` (`status` `error`).
- **Size.** No section's complete report, with its envelope, exceeds 1,024 bytes (`test/unit/config-catalog.test.ts` builds the worst case of each).
- **Names are kept.** A setting that has `writable_since` is never renamed, retyped or narrowed without a major version. One without it may still be renamed in a minor release, because no device acts on it.

How one value is judged, in this order; the first reason that applies is the one in `rejected_config`:
1. `unknown_setting`: the section has no such setting in the device's edition.
2. `not_writable`: set at the board only, or not changeable in the device's edition. This comes before the value is looked at.
3. `invalid_type`: wrong JSON type, or a word outside `values`. `true` is not a number and `1` is not `true`. An `integer` is a JSON number with no fractional part, so `15000.0` is one.
4. `out_of_range`: outside `minimum`/`maximum` (both included), outside `min_bytes`/`max_bytes` counted in UTF-8 bytes, a character the `pattern` does not list, or a control character (below U+0020, or U+007F) in any text.
5. `conflict`: a rule of the section (`a` `gte`, `gt` or `ne` `b`) would be broken. A rule is judged only when the change names one of its two settings and none of those was refused above, with the asked value where one is given and the stored one otherwise; each setting of the rule that the change names is refused.
6. `storage_failed`: the board could not save. Nothing is applied: `status` is `error` and every setting of the command is listed.

A `pattern` has one form, `^[A-Za-z0-9<others>]+$` (or `*$`): letters, digits and the listed characters, checked over the whole value. A receiver treats a reason or an error code it does not know as a refusal. `config_catalog_vectors.json` holds cases with the expected answer; the package's `checkConfigChange`, the firmware and the backend are each tested against it.

## Extensibility
- Unknown top-level keys tolerated (future evolution) except if they collide with any deprecated alias or reserved future keys announced in CHANGELOG.

## Versioning
- Current `schema_version`: 1
- Additions remain optional; breaking changes introduce new schema set.
