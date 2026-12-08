# v0.10.0 - Configuration Messages

**Release date:** 2026-12-08
**Type:** Backward-compatible minor release (new message types)

## Overview

The firmware has been sending configuration get/set messages under codes 400–402, which this package defines as `command`, `commandResponse` and `controlResponse`, so its configuration replies failed validation. v0.10.0 gives configuration messages their own codes. 400–402 keep their meaning.

## Changes

- New message types, each requiring its `message_type`:
  - `configGetRequest` (404): request a device's configuration
  - `configGetResponse` (405): the device's configuration, one object per section
  - `configSetCommand` (406): change a device's configuration; answered by `configSetResponse` (403)
- `ConfigSetResponseMessage` type and guard for 403.
- `classifyAndValidate()` sends `bridge` and `hybrid` payloads without `message_type` or `device_role` to the unified device schemas; they used to fail as `sensorHeartbeat`.
- `mqtt_v1_bundle.json` lists every schema.
- README rewritten.
- Development-dependency advisories cleared (`npm audit`: 0).

## Compatibility

No existing rule is tightened; every payload valid in v0.9.0 stays valid.

## Firmware migration

1. Send the config-get response as 405, with `firmware_version`, the request's `correlation_id` and the real `device_type`.
2. Accept 400 and 404, and 402 and 406, inbound for one release; then drop 400/402 for configuration.
3. Raise the dependency to `^0.10.0` (a `^0.9.0` range does not include 0.10.0).

## Publish

Follow [PUBLISH_CHECKLIST.md](../../PUBLISH_CHECKLIST.md). Merging the pull request titled `release: mqtt-schema v0.10.0` tags and publishes.
