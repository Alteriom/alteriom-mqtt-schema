# Release Summaries

Historical release documentation for @alteriom/mqtt-schema.

## Available Releases

### v0.11.0 (Current Release)
- **[V0110_RELEASE_SUMMARY.md](./V0110_RELEASE_SUMMARY.md)** - Topic contract, downlink envelope and claim code vectors

**Highlights**: Per-device topics under `alteriom/v1/d/<device>/`, topic helpers, claim code test vectors

### v0.10.0
- **[V0100_RELEASE_SUMMARY.md](./V0100_RELEASE_SUMMARY.md)** - Configuration messages and classifier fix

**Highlights**: Config get/set on codes 404–406, bridge/hybrid classification, strict schema tests

### v0.9.0
- **[V090_RELEASE_SUMMARY.md](./V090_RELEASE_SUMMARY.md)** - Shared transport validation and protocol coverage

**Highlights**: Container transport validation, LoRa/painlessMesh/serial/BLE identifiers, standalone raw-schema compatibility

### v0.8.1
- **[V081_RELEASE_SUMMARY.md](./V081_RELEASE_SUMMARY.md)** - Release notes and compatibility verification

**Highlights**: PainlessMesh v1.8.2 compatibility, 161 tests passing, 6 new bridge fixtures

### v0.7.3
- **[V073_RELEASE_SUMMARY.md](./V073_RELEASE_SUMMARY.md)** - Release notes and feature highlights
- **[RELEASE_READY_V073.md](./RELEASE_READY_V073.md)** - Pre-release checklist and verification

**Highlights**: Message batching, compression support, comprehensive examples, 87% test coverage

### v0.7.1
- **[V071_RELEASE_SUMMARY.md](./V071_RELEASE_SUMMARY.md)** - Release notes and feature highlights

**Highlights**: Message type codes, PainlessMesh bridge schema, fast classification

## Next Release

📍 **v0.11.0** (2026-12-09)

See root documentation for current release:
- **[CHANGELOG.md](../../CHANGELOG.md)** - Complete version history (redirect file)
- **[docs/mqtt_schema/CHANGELOG.md](../mqtt_schema/CHANGELOG.md)** - Detailed changelog

**v0.11.0 Highlights**:
- ✅ Topic contract (`schemas/topics.json`) and the helpers `buildTopic`, `parseTopic`, `checkTopic`
- ✅ Claim code test vectors for firmware and backend
- ✅ Downlink envelope: commands no longer require `firmware_version`

**v0.10.0 Highlights**:
- ✅ `configGetRequest` (404), `configGetResponse` (405), `configSetCommand` (406)
- ✅ Bridge and hybrid payloads classify to the unified device schemas
- ✅ Strict-mode compile and negative tests for every schema

**v0.9.0 Highlights**:
- ✅ Shared `transport_metadata` validation across standard and container envelopes
- ✅ LoRa, painlessMesh, serial, and BLE transport identifiers
- ✅ LoRa bridge and mesh-status parity
- ✅ 96 Vitest tests plus 98 CJS/ESM fixture validations

**v0.8.0 Highlights**:
- ⚠️ Breaking changes: Gateway code realignment (300→305, 301→306)
- Unified device schemas (101-105) for sensor/gateway/bridge/hybrid
- HTTP transport support via `transport_metadata`
- Bridge management schemas (610-614) for painlessMesh v1.8.0+
- Automatic legacy code translation with 6-month migration window

**Migration**: See [V080_BREAKING_CHANGES.md](../../V080_BREAKING_CHANGES.md)

## Release Process

For maintainers, see [PUBLISH_CHECKLIST.md](../../PUBLISH_CHECKLIST.md) for the release workflow.
