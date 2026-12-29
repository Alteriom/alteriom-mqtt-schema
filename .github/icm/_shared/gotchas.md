---
verified_at: 2026-12-29
verified_commit: 860a744dea8935b7f5a191fc73fb2b7c29b38a1a
---

# Gotchas — traps with a history here

## A schema change that CI never sees

`pr-validation.yml` is skipped when every changed file is Markdown or under `docs/` (its `paths-ignore`), and `schema-verify.yml` watches `schemas/`, `scripts/`, `test/` and the package files, not `docs/mqtt_schema/` (its `paths`). A pull request that edits only `docs/mqtt_schema/` therefore runs no build, test or schema check. A schema change always commits the regenerated `src/schemas/` copy (`npm run build`; `scripts/check-schema-sync.cjs` fails without it), which brings `pr-validation.yml` in, and runs `npm run verify` locally first.

## Node 18 in the CI matrix

Node 18 left the test matrices in #83: the jobs run Node 20 and 22 (`.github/workflows/pr-validation.yml:32`, `.github/workflows/schema-verify.yml:25`). It left because current vitest needs Node 20.12 or later, so a devDependency bump failed `Run Tests (18)` and `verify (node 18.x)` alone: issue #78 records Dependabot pull request #77 blocked that way. `package.json:108` still declares `node >=16`, which no job tests; changing `engines` is a person's decision, never made inside a bump.

## Runtime advisories arrive through Ajv

`ajv` and `ajv-formats` are runtime dependencies (`package.json:177`), so an advisory in their tree (issue #78: `fast-uri` via `ajv`) reaches every consumer, while the development group's bumps do not touch it. `.github/dependabot.yml` groups production and development minor and patch updates separately and ignores every major; a transitive fix may need a lockfile refresh by hand (`npm audit --omit=dev` shows the runtime tree).

## The package's size and its file list

`pr-validation.yml` fails a packed tarball over 100 KB; the package was cut from 116 KB to 90 KB in #30 by shipping only the declarations listed in `package.json` `files` (`package.json:88`), and from 114 KB to 86 KB when the settings catalogue came in, by embedding the schemas on one line without their descriptions (`scripts/copy-schemas.cjs:150`). The embedded text is in the package twice, CJS and ESM, so data added to `src/schema_data.ts` counts double; npm packs files of the same name side by side, so comments removed from one build save nothing. A new entry point needs its line in `files`, `exports` and `typesVersions`, or it is missing from the package while every test passes against the local build.

## Files that look current and are not

`docs/mqtt_schema/mqtt_v1_bundle.json` lists every `*.schema.json` beside it, held by `test/unit/schema-integrity.test.ts`, the catalogue's own `config_catalog.schema.json` included, which is not a message schema; what is copied and shipped is `copyList` in `scripts/copy-schemas.cjs:19`. The documents that keep stale code lists or version numbers are under "Known drift" in [documents.md](documents.md).
