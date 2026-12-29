/* Removes from a JSON Schema the keywords that say nothing to a validator.
 *
 * The compiled modules carry every schema twice (CJS and ESM), and descriptions
 * were half of that text. The embedded copies leave them out; the files shipped
 * under schemas/ keep them. Used by copy-schemas.cjs, proven by
 * test/unit/embedded-schemas.test.ts.
 */
const ANNOTATIONS = new Set(['description', 'title', 'examples', '$comment']);
// Keywords whose value maps names to schemas or lists: a name in there is not a keyword,
// so a property called "description" stays.
const NAME_MAPS = new Set([
  'properties',
  'patternProperties',
  '$defs',
  'definitions',
  'dependentSchemas',
  'dependentRequired'
]);
// Keywords whose value is data, kept exactly as it is.
const DATA = new Set(['const', 'enum', 'default', 'required']);

function withoutAnnotations(node, inNameMap = false) {
  if (Array.isArray(node)) return node.map((item) => withoutAnnotations(item));
  if (node === null || typeof node !== 'object') return node;
  const out = {};
  for (const [key, value] of Object.entries(node)) {
    if (inNameMap) out[key] = withoutAnnotations(value);
    else if (ANNOTATIONS.has(key)) continue;
    else if (DATA.has(key)) out[key] = value;
    else out[key] = withoutAnnotations(value, NAME_MAPS.has(key));
  }
  return out;
}

module.exports = { withoutAnnotations };
