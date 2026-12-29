---
verified_at: 2026-12-29
verified_commit: 860a744dea8935b7f5a191fc73fb2b7c29b38a1a
---

# Architecture — where each part of the package lives

## The source of truth and its copies

- `docs/mqtt_schema/` holds the authoritative JSON Schemas, `types.ts`, the fixtures and `validation_rules.md`. A schema is edited there and nowhere else.
- `scripts/copy-schemas.cjs:19` (`copyList`) copies them into `src/schemas/`, which is committed and must match (`scripts/check-schema-sync.cjs`, `npm run verify:schemas`), and into `schemas/`, the copy the package ships, which is ignored (`.gitignore:4`). A schema missing from `copyList` is neither validated nor published.
- The same script generates `src/schema_data.ts` (`scripts/copy-schemas.cjs:150`), the schemas embedded as constants so no file is read at runtime, and copies `types.ts` to `src/generated/types.ts` (`scripts/copy-schemas.cjs:86`). An embedded schema is on one line and without its descriptions, titles and examples (`scripts/schema-annotations.cjs`; `test/unit/embedded-schemas.test.ts` holds that it validates as the file does); contract data is embedded whole; the files in `notEmbedded` (`scripts/copy-schemas.cjs:77`) ship under `schemas/` only. Both are ignored (`.gitignore:8`, `.gitignore:9`) and never edited by hand.

## The code

- `src/validators.ts` — one Ajv instance (`src/validators.ts:104`: `strict: false`, `allErrors`, `allowUnionTypes`, ajv-formats, the envelope registered so `$ref`s resolve); every validator compiled at module load; `classifyAndValidate` (`src/validators.ts:289`) tries the `message_type` code first (`MESSAGE_TYPE_MAP`, `src/validators.ts:237`, after translating legacy 300/301 at `src/validators.ts:296`), then event and shape heuristics in order, and falls back to the sensor heartbeat. A result's `errors` are `instancePath message` strings (`toResult`).
- `src/topics.ts` wraps the topic contract, `docs/mqtt_schema/topics.json` (layouts, channels and the codes each carries): `buildTopic`, `parseTopic`, `channelForCode`, `checkTopic`. The JSON file is the source; the firmware and the backend read it directly from `schemas/topics.json`. `docs/mqtt_schema/provisioning/claim_code_vectors.json` is shipped as a file only (`notEmbedded` in `scripts/copy-schemas.cjs`): the package carries the vectors, not an implementation.
- `src/config.ts` wraps the settings catalogue, `docs/mqtt_schema/config_catalog.json` (every configuration section and setting carried by codes 403 to 406): `configCatalog`, `configSection`, `checkConfigChange`, `isConfigSettingWritable`. `config_catalog.schema.json` is the shape of that file, not a message schema, and `config_catalog_vectors.json` holds the check cases the firmware and the backend prove their own checks against; both ship as files only. The firmware generates its settings table from `schemas/config_catalog.json`.
- `src/index.ts` is the export surface; `src/types.ts` re-exports `src/generated/types.ts`; `types/ota-manifest.d.ts` is hand-written.
- What the package exports and ships: `package.json` `exports` and `files` (`package.json:88`); `sideEffects: false`.

## The build

The dual CJS/ESM build and the schema embedding are explained in `DEVELOPMENT.md` "Understanding the Dual-Build System" and "Schema Embedding Strategy": `tsconfig.json` builds `dist/cjs/` with declarations, `tsconfig.esm.json` builds `dist/esm/`, and `scripts/post-esm.cjs` marks it `type: module`. ESM imports in `src/` carry `.js` extensions.

## Who consumes it

Alteriom/alteriom-firmware and Alteriom/alteriom-sugarshack declare `@alteriom/mqtt-schema` in their `package.json`, and Alteriom/painlessMesh does too. A change to a required field, an enum or a message code reaches all of them: [schema-rules.md](schema-rules.md) says what that costs.
