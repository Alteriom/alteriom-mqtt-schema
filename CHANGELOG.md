# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

> **Note**: For detailed schema-level changes and comprehensive version history, see [docs/mqtt_schema/CHANGELOG.md](./docs/mqtt_schema/CHANGELOG.md)

## [Unreleased]

## [0.13.0] - 2026-12-29

### Added
- The settings catalogue: `schemas/config_catalog.json` lists every configuration section and setting carried by codes 403 to 406 (95 settings in 14 sections), with type, limits, unit, the edition from which the platform may change it, what is set at the board only and what is secret. `configCatalog`, `configSection`, `checkConfigChange` and `isConfigSettingWritable` wrap it, also from `@alteriom/mqtt-schema/config`. `schemas/config_catalog.schema.json` describes the file, and `schemas/config_catalog_vectors.json` gives check cases for the firmware and the backend to prove their own checks against.
- `configSetResponse` (403): optional `result.rejected_config`, the reason each refused setting was refused. Types `ConfigRejectReason`, `ConfigSetErrorCode`.
- `configGetResponse` (405): optional `metadata.catalog_version`, `metadata.part`, `metadata.parts`, `error_code` and `error_message`. A report may now be sent without being asked, with no `correlation_id`.
- Rules for all of it in `validation_rules.md`, "Configuration and the settings catalogue": one section per message, a change is applied whole or not at all, secrets are never sent.

### Changed
- Descriptions only on `configGetRequest` (404), `configSetCommand` (406) and `command` (400), whose examples no longer show `set_interval` and `update_config`. Every payload that was valid stays valid.
- Smaller package (86 KB packed, from 98 KB, with the catalogue added): the compiled modules embed each schema on one line and without its descriptions, titles and examples, which a validator does not read, and no longer embed the two files no module uses (the bundle index and the OTA manifest schema). Validation is unchanged, and every file under `schemas/` ships complete as before.

## [0.12.1] - 2026-12-12

0.12.0 was never published: its GitHub release was made before the version was set, and the repository's immutable releases keep that tag name used. 0.12.1 is the first release with this change; there is no other difference.

### Changed
- `meshTopology` (601): `connections[].link_quality` is now a percentage, 0 to 100 (it was a score from 0 to 1). Alteriom firmware 3.0.0 already sends 0 to 100. Every payload that was valid stays valid, but a value such as 0.95 now reads as 0.95 %, not 95 %: a producer that sent a 0 to 1 score multiplies it by 100. The TypeScript comment says 0-100.

## [0.11.0] - 2026-12-09

### Added
- The topic contract: `schemas/topics.json` (layouts, channels, the codes each channel carries) and the helpers `buildTopic`, `parseTopic`, `channelForCode`, `checkTopic`, `deviceSubscriptions` and `topicContract`, also exported from `@alteriom/mqtt-schema/topics`. Topics are `alteriom/v1/d/<device>/up|down/<channel>`, with a gateway's relayed sensors under `.../d/<gateway>/node/<sensor>/...`.
- `schemas/provisioning/claim_code_vectors.json`: test vectors for the device claim code, for the firmware and the backend to prove their implementations against.
- Fixtures for commands as a backend sends them: `command_downlink`, `config_get_request_downlink`, `config_set_command_downlink`.

### Changed
- `command` (400), `configGetRequest` (404) and `configSetCommand` (406) no longer require `firmware_version`: they are sent to a device, not by one. Every payload that was valid stays valid. `CommandMessage.firmware_version` is now optional in the TypeScript type.

## [0.10.0] - 2026-12-08

### Fixed
- `classifyAndValidate()` now sends `bridge` and `hybrid` payloads without `message_type` or `device_role` to the unified device validators; they were classified as `sensorHeartbeat` and always failed.

### Added
- Configuration messages with their own codes: `configGetRequest` (404), `configGetResponse` (405) and `configSetCommand` (406), with schemas, validators, types, guards and fixtures. The firmware currently sends these as 400–402, which the schema defines as command messages; it moves to the new codes next. 400–402 are unchanged.
- `ConfigSetResponseMessage` type and `isConfigSetResponseMessage()` guard for message type 403; `classifyMessage()` recognises 403.

### Security
- Cleared the remaining development-dependency advisories (cross-spawn critical; brace-expansion, js-yaml, figlet high; glob, minimatch, @humanfs/node moderate) with `npm audit fix` and rimraf 6. `npm audit` reports 0. The published package's runtime dependencies are unchanged.

### Testing
- Every schema must compile under Ajv strict mode, the v1 bundle must list every schema, every envelope code must have a validator, and 14 invalid payloads must be rejected.

### Documentation
- Rewrote the README around installing, validating, classifying and the message type table.

## [0.9.0] - 2026-12-07

### Fixed
- Reused the envelope's locally resolvable transport metadata contract for batch and compressed envelope validation.

### Added
- LoRa, painlessMesh, serial, and BLE transport identifiers, plus LoRa mesh bridging.

### Security
- Updated the lockfile to resolve AJV's `fast-uri` dependency to 3.1.9, addressing the host-confusion advisories fixed in 3.1.6 (#78).

### Documentation and Release Tooling
- CI no longer tests on Node 18 (end of life since April 2025); the test matrices now run Node 20 and 22.
- Updated transport and release documentation for v0.9.0.
- Fixed `release:prepare` changelog discovery and package-lock version synchronization.
- Corrected npm repository metadata and export-condition ordering for package consumers.

## [0.8.2] - 2026-03-28

### Added
- **CONFIG_SET_RESPONSE (code 403)**: New schema, validator, and enum entry for firmware response to CONFIG_SET_COMMAND (Type 402)
- **Three-way alignment**: Schema library verified aligned with alteriom-firmware and painlessMesh repos
- **HTTP transport verification**: Confirmed `transport_metadata` support with 13 integration tests
- **Full coverage for codes 600-614**: Verified all bridge management codes have corresponding schema files

### Changed
- Updated `MessageType` enum with `CONFIG_SET_RESPONSE: 403` entry
- Updated envelope schema to include code 403 in valid message type codes

## [0.8.1] - 2025-11-11

### Changed
- **PainlessMesh v1.8.2 Compatibility Verification**
  - Verified full compatibility with painlessMesh v1.8.2 features
  - Multi-bridge coordination (Type 613) with load balancing strategies
  - Message queue for offline mode with priority-based queuing
  - All existing schemas (v0.8.0) fully support painlessMesh v1.8.2

### Added
- 6 new bridge management test fixtures
- 161 total tests passing (69 unit + 49 CJS + 49 ESM fixtures)
- Documentation updates referencing painlessMesh v1.8.0-v1.8.2+ support

### Fixed
- Bridge coordination schema validation for multi-bridge scenarios
- Documentation accuracy for v1.8.2 compatibility

## [0.8.0] - 2025-11-08

### Added - **MAJOR RELEASE: Unified Firmware & Bridge Management**
- **5 New Bridge Management Message Types (610-614)**:
  - `bridge_status` (610): Bridge health and connectivity broadcasts
  - `bridge_election` (611): RSSI-based bridge election candidacy
  - `bridge_takeover` (612): Bridge role takeover announcements
  - `bridge_coordination` (613): Multi-bridge coordination and load balancing
  - `time_sync_ntp` (614): Bridge-to-mesh NTP time distribution
- **Unified Device Schemas (101-105)**: Support for sensors, gateways, bridges, and hybrid devices
- **HTTP Transport Support**: `transport_metadata` for REST API integration
- **Gateway Code Realignment**: Status codes 300→305, 301→306 with automatic legacy translation

### Changed
- Extended `device_config` (700) with `bridge_config` section for unified firmware
- Extended `mesh_status` (604) with bridge health tracking fields
- Updated message type code table with bridge management category

### Breaking Changes
- Gateway status code changes (300→305, 301→306)
- Automatic legacy code translation provided for backward compatibility
- See [V080_BREAKING_CHANGES.md](./V080_BREAKING_CHANGES.md) for migration guide

## [0.7.3] - 2025-10-30

### Added
- **Message Batching**: 50-90% protocol overhead reduction via `batch_envelope` (800)
- **Compression Support**: 60-80% bandwidth savings with gzip, zlib, brotli, deflate via `compressed_envelope` (810)
- **Comprehensive Examples**: 9 examples across 4 categories in examples repository
- **Professional Code Quality Tooling**:
  - ESLint with TypeScript support
  - Prettier code formatting
  - Husky git hooks
  - lint-staged for pre-commit checks
- **Enhanced Test Coverage**: 87% coverage with 134 tests (28 unit, 12 integration, 68 fixtures)

### Changed
- Reorganized project structure for better maintainability
- Enhanced documentation with more examples and guides

## [0.7.1] - 2025-10-27

### Added
- **Message Type Codes**: Optional `message_type` field for 90% faster classification
- **PainlessMesh Bridge Schema** (603): Mesh protocol integration support
- Type guards for all message types
- MessageTypeCodes constant enum for type safety

### Changed
- Classification logic with O(1) lookup when `message_type` provided
- Heuristic classification as fallback for backward compatibility

### Performance
- Classification speed improved from O(n) to O(1) with message type codes
- Average classification time < 0.01ms with type codes

## [0.7.0] - 2025-10-25

### Added
- **Best-in-Class OTA Management**:
  - Comprehensive OTA manifest schema with security features
  - Rollback support with version comparison
  - Delta updates for bandwidth efficiency
  - Enhanced firmware status tracking with progress monitoring
- **Device Configuration Management** (700):
  - Remote configuration without firmware updates
  - Unified configuration for sensors and gateways
  - Configuration versioning and audit trail

### Changed
- Enhanced `firmware_status` (500) with OTA scheduling and progress tracking
- Improved validation rules documentation

## [0.6.0] - 2025-10-20

### Added
- **Enhanced Location & Geolocation Support**:
  - GPS, cell tower, IP-based, and manual location tracking
  - Support for indoor positioning (iBeacon, WiFi triangulation)
  - Elevation, altitude, and floor level tracking
- **Extended Sensor Metadata**:
  - Accuracy tracking (%, absolute)
  - Calibration dates and offsets
  - Operational ranges (min/max)
  - Quality scores (0.0-1.0)
- **Comprehensive Gateway Health Metrics**:
  - Storage metrics (total/used/free)
  - Network interface statistics
  - Error counters (24h tracking)
  - Uptime and restart tracking

### Changed
- All new fields are optional for backward compatibility
- Enhanced type definitions with new interfaces

## [0.5.0] - 2025-10-12

### Added
- **Standardized Device Control**:
  - `command` schema (400) for device control commands
  - `command_response` schema (401) for execution results
  - Event-based discrimination (`event: "command"`)
  - Correlation IDs for request/response tracking
  - Priority-based command queue support

### Deprecated
- `control_response` schema in favor of `command_response`

## [0.4.0] - 2025-10-11

### Added
- **Mesh Network Schemas**:
  - `mesh_node_list` (600): Active mesh network nodes
  - `mesh_topology` (601): Mesh network topology and connections
  - `mesh_alert` (602): Mesh network alerts and warnings
- Enhanced classification for mesh message types

## [0.3.x] - 2025-09-28 to 2025-10-08

### Added (0.3.2 - 0.3.11)
- Release automation improvements
- Documentation enhancements
- Schema verification scripts
- Build tooling improvements
- Test fixture validation
- Wiki generation automation

## [0.2.0] - 2025-09-25

### Added
- **Gateway Metrics Support**:
  - `gateway_metrics` schema for gateway health monitoring
  - System metrics (CPU, memory, storage)
  - Network statistics
  - Connected device tracking

### Changed
- Enhanced classification heuristics
- Improved validator error messages

## [0.1.0] - 2025-09-20

### Added
- Initial release with core MQTT v1 schemas
- **Sensor Schemas**:
  - `sensor_data` (200): Sensor telemetry readings
  - `sensor_heartbeat` (201): Sensor presence checks
  - `sensor_status` (202): Sensor status changes
- **Gateway Schemas**:
  - `gateway_info` (300): Gateway identification
- **Base Infrastructure**:
  - Dual CJS/ESM build system
  - Ajv-based validation
  - TypeScript type definitions
  - Embedded schema distribution
- Tree-shakeable validators
- Forward-compatible design (`additionalProperties: true`)

---

## Version History Summary

| Version | Date | Type | Key Features |
|---------|------|------|--------------|
| 0.10.0 | 2026-12-08 | Minor | Config messages 404–406, bridge/hybrid classification fix, README rewrite |
| 0.9.0 | 2026-12-07 | Minor | Shared transport validation, new transport identifiers, fast-uri security fix |
| 0.8.2 | 2026-03-28 | Patch | CONFIG_SET_RESPONSE (403), three-way alignment |
| 0.8.1 | 2025-11-11 | Patch | PainlessMesh v1.8.2 compatibility |
| 0.8.0 | 2025-11-08 | Major | Unified firmware, bridge management, HTTP transport |
| 0.7.3 | 2025-10-30 | Minor | Message batching, compression, code quality tools |
| 0.7.1 | 2025-10-27 | Minor | Message type codes, performance optimization |
| 0.7.0 | 2025-10-25 | Minor | OTA management, device configuration |
| 0.6.0 | 2025-10-20 | Minor | Location tracking, enhanced metrics |
| 0.5.0 | 2025-10-12 | Minor | Device control commands |
| 0.4.0 | 2025-10-11 | Minor | Mesh network schemas |
| 0.3.x | 2025-09-28 | Patch | Tooling and automation |
| 0.2.0 | 2025-09-25 | Minor | Gateway metrics |
| 0.1.0 | 2025-09-20 | Major | Initial release |

---

## Links

- **GitHub Repository**: https://github.com/Alteriom/alteriom-mqtt-schema
- **npm Package**: https://www.npmjs.com/package/@alteriom/mqtt-schema
- **Detailed Changelog**: [docs/mqtt_schema/CHANGELOG.md](./docs/mqtt_schema/CHANGELOG.md)
- **Migration Guides**: [docs/releases/](./docs/releases/)
- **Breaking Changes**: [V080_BREAKING_CHANGES.md](./V080_BREAKING_CHANGES.md)
