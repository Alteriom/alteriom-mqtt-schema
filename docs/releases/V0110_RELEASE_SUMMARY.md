# v0.11.0 - Topic Contract

**Release date:** 2026-12-09
**Type:** Backward-compatible minor release (new contract data and helpers)

## Overview

Until now the package described message payloads but not where they travel. v0.11.0 adds the topic contract of the platform's Phase 1: every device has its own branch, `alteriom/v1/d/<device>/up|down/<channel>`, and a gateway relays its sensors under `alteriom/v1/d/<gateway>/node/<sensor>/...`. The firmware, the backend and the broker's rules are written against the same file.

## Changes

- `schemas/topics.json`: the layouts, the channels, and the message codes each channel carries. Every envelope code is in exactly one channel or in `unrouted_codes`.
- Helpers, from the package root and from `@alteriom/mqtt-schema/topics`: `buildTopic`, `parseTopic`, `channelForCode`, `checkTopic`, `deviceSubscriptions`, `topicContract`.
- `schemas/provisioning/claim_code_vectors.json`: test vectors for the device claim code, so the firmware and the backend can prove their implementations against the same values.
- A downlink envelope (`envelope.schema.json#/$defs/downlink_envelope`): `command` (400), `configGetRequest` (404) and `configSetCommand` (406) no longer require `firmware_version`, because the backend sends them, not a device.
- Fixtures for commands as a backend sends them.

## Compatibility

One rule is relaxed and none is tightened: every payload valid in v0.10.0 stays valid, and the 53 fixtures of v0.10.0 validate unchanged. `CommandMessage.firmware_version` becomes optional in the TypeScript type, so code that reads it without a check on a command needs one.

## Using it

1. Raise the dependency to `^0.11.0` (a `^0.10.0` range does not include 0.11.0).
2. Build topics with `buildTopic` and check an incoming topic against its payload with `checkTopic`, in place of topic strings written by hand.
3. Prove a claim code implementation against `claim_code_vectors.json`.

## Publish

Follow [PUBLISH_CHECKLIST.md](../../PUBLISH_CHECKLIST.md). Merging the pull request titled `release: mqtt-schema v0.11.0` tags and publishes.
