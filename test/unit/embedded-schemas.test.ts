import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import * as embedded from '../../src/schema_data';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore: a build script, with no declarations
import { withoutAnnotations } from '../../scripts/schema-annotations.cjs';

// The compiled modules embed each schema without its descriptions, to keep the
// package small (scripts/copy-schemas.cjs). These tests hold that the embedded
// copy validates exactly as the file does.

const schemaDirectory = resolve(process.cwd(), 'docs/mqtt_schema');
const read = (name: string): any =>
  JSON.parse(readFileSync(resolve(schemaDirectory, name), 'utf8'));
const constantOf = (file: string): string =>
  file
    .replace(/[-./]/g, '_')
    .replace(/_schema_json$/, '_schema')
    .replace(/\.json$/, '');

const embeddedSchemas = Object.keys(embedded).filter((name) => name.endsWith('_schema'));
const schemaFiles = readdirSync(schemaDirectory)
  .filter((file) => file.endsWith('.schema.json'))
  .filter((file) => constantOf(file) in embedded);

describe('withoutAnnotations', () => {
  it('removes descriptions, titles, examples and comments, at every depth', () => {
    expect(
      withoutAnnotations({
        title: 'T',
        description: 'D',
        $comment: 'C',
        type: 'object',
        properties: { a: { type: 'string', description: 'D', examples: ['x'] } },
        allOf: [{ description: 'D', required: ['a'] }],
        items: { title: 'T', type: 'number' },
      })
    ).toEqual({
      type: 'object',
      properties: { a: { type: 'string' } },
      allOf: [{ required: ['a'] }],
      items: { type: 'number' },
    });
  });

  it('keeps a property, a definition or a dependency that bears such a name', () => {
    const schema = {
      properties: {
        description: { type: 'string', description: 'D' },
        title: { type: 'string' },
        examples: { type: 'array', items: { properties: { $comment: { type: 'string' } } } },
      },
      patternProperties: { '^title': { type: 'string', title: 'T' } },
      $defs: { description: { type: 'object', properties: { title: { const: 1 } } } },
      dependentSchemas: { title: { required: ['description'] } },
      dependentRequired: { description: ['title', 'examples'] },
      required: ['description', 'title'],
    };
    expect(withoutAnnotations(schema)).toEqual({
      properties: {
        description: { type: 'string' },
        title: { type: 'string' },
        examples: { type: 'array', items: { properties: { $comment: { type: 'string' } } } },
      },
      patternProperties: { '^title': { type: 'string' } },
      $defs: { description: { type: 'object', properties: { title: { const: 1 } } } },
      dependentSchemas: { title: { required: ['description'] } },
      dependentRequired: { description: ['title', 'examples'] },
      required: ['description', 'title'],
    });
  });

  it('leaves data alone: const, enum and default values', () => {
    const schema = {
      const: { title: 'kept', description: 'kept' },
      enum: [{ description: 'kept' }, 'title'],
      default: { examples: ['kept'], nested: { $comment: 'kept' } },
    };
    expect(withoutAnnotations(schema)).toEqual(schema);
  });

  it('does not change the schema it is given', () => {
    const schema = { description: 'D', properties: { a: { title: 'T' } } };
    const before = JSON.stringify(schema);
    withoutAnnotations(schema);
    expect(JSON.stringify(schema)).toBe(before);
  });
});

describe('embedded schemas', () => {
  it('cover every message schema and the envelope', () => {
    expect(schemaFiles.length).toBeGreaterThanOrEqual(38);
    expect(schemaFiles.map(constantOf).sort()).toEqual(embeddedSchemas.sort());
  });

  it.each(schemaFiles)('%s is the file without its annotations', (file) => {
    const constant = (embedded as Record<string, unknown>)[constantOf(file)];
    expect(constant).toEqual(withoutAnnotations(read(file)));
    expect(JSON.stringify(constant).length).toBeLessThan(JSON.stringify(read(file)).length);
  });

  it('keep the two properties that are called description', () => {
    expect(JSON.stringify((embedded as any).envelope_schema)).toContain(
      '"description":{"type":"string","maxLength":256}'
    );
    expect(JSON.stringify((embedded as any).mesh_status_schema)).toContain('"description":{');
    expect(JSON.stringify((embedded as any).envelope_schema)).not.toContain('"description":"');
  });

  it('embed contract data whole', () => {
    expect((embedded as any).topics_json).toEqual(read('topics.json'));
    expect((embedded as any).config_catalog_json).toEqual(read('config_catalog.json'));
  });

  // Every fixture against every schema, valid or not: the verdict and the errors of
  // the embedded copy are those of the file.
  it('give the same verdict and the same errors as the files, for every fixture', () => {
    const compileAll = (schemaOf: (file: string) => unknown) => {
      const ajv = new Ajv({ strict: false, allErrors: true, allowUnionTypes: true });
      addFormats(ajv);
      ajv.addSchema(schemaOf('envelope.schema.json') as object, 'envelope.schema.json');
      return Object.fromEntries(
        schemaFiles
          .filter((file) => file !== 'envelope.schema.json')
          .map((file) => [file, ajv.compile(schemaOf(file) as object)])
      );
    };
    const fromFiles = compileAll(read);
    const fromEmbedded = compileAll((file) => (embedded as Record<string, unknown>)[constantOf(file)]);

    const fixtureDirectory = resolve(schemaDirectory, 'fixtures');
    const fixtures = readdirSync(fixtureDirectory).filter((file) => file.endsWith('.json'));
    expect(fixtures.length).toBeGreaterThanOrEqual(63);
    let compared = 0;
    let refused = 0;
    for (const fixture of fixtures) {
      const payload = JSON.parse(readFileSync(resolve(fixtureDirectory, fixture), 'utf8'));
      for (const file of Object.keys(fromFiles)) {
        const expected = fromFiles[file](payload);
        const expectedErrors = (fromFiles[file].errors ?? []).map(
          (e) => `${e.instancePath} ${e.keyword} ${e.message}`
        );
        const actual = fromEmbedded[file](payload);
        const actualErrors = (fromEmbedded[file].errors ?? []).map(
          (e) => `${e.instancePath} ${e.keyword} ${e.message}`
        );
        expect(actual, `${fixture} against ${file}`).toBe(expected);
        expect(actualErrors, `${fixture} against ${file}`).toEqual(expectedErrors);
        compared++;
        if (!expected) refused++;
      }
    }
    expect(compared).toBe(fixtures.length * Object.keys(fromFiles).length);
    // Most pairs are a fixture against another message's schema, so refusals are compared too.
    expect(refused).toBeGreaterThan(1000);
  });
});
