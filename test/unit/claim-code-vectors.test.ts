import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The package ships the vectors, not an implementation: firmware (C++) and
// backend (Python) each write their own and prove it against this file. The
// reference below exists only to keep the file itself honest.
const file = JSON.parse(
  readFileSync(
    resolve(process.cwd(), 'docs/mqtt_schema/provisioning/claim_code_vectors.json'),
    'utf8'
  )
);
const ALPHABET: string = file.algorithm.alphabet;

function claimCode(secretHex: string, epoch: number): string {
  const message = Buffer.concat([Buffer.from('alteriom-claim-v1', 'ascii'), Buffer.alloc(4)]);
  message.writeUInt32BE(epoch, message.length - 4);
  const mac = createHmac('sha256', Buffer.from(secretHex, 'hex')).update(message).digest();
  let bits = 0n;
  for (let i = 0; i < 5; i++) bits = (bits << 8n) | BigInt(mac[i]);
  let code = '';
  for (let i = 7; i >= 0; i--) code += ALPHABET[Number((bits >> BigInt(i * 5)) & 31n)];
  return code;
}

function normalize(typed: string): string | null {
  const code = typed
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0');
  return code.length === 8 && [...code].every((c) => ALPHABET.includes(c)) ? code : null;
}

describe('claim code vectors', () => {
  it('uses the Crockford alphabet: 32 symbols, no I, L, O or U', () => {
    expect(ALPHABET).toHaveLength(32);
    expect(new Set(ALPHABET).size).toBe(32);
    for (const c of 'ILOU') expect(ALPHABET).not.toContain(c);
  });

  it.each(file.vectors as Array<{ name: string; secret_hex: string; epoch: number; code: string; display: string }>)(
    '$name',
    ({ secret_hex, epoch, code, display }) => {
      expect(secret_hex).toMatch(/^[0-9a-f]{64}$/);
      expect(claimCode(secret_hex, epoch)).toBe(code);
      expect(display).toBe(`${code.slice(0, 4)}-${code.slice(4)}`);
    }
  );

  it('gives a different code for every epoch of one secret', () => {
    const sample = (file.vectors as Array<{ name: string; code: string }>).filter((v) =>
      v.name.startsWith('sample-')
    );
    expect(sample.length).toBeGreaterThan(4);
    expect(new Set(sample.map((v) => v.code)).size).toBe(sample.length);
  });

  it.each(file.normalization.accepted as Array<{ typed: string; code: string }>)(
    'reads "$typed" as $code',
    ({ typed, code }) => {
      expect(normalize(typed)).toBe(code);
    }
  );

  it.each(file.normalization.rejected as string[])('rejects %j', (typed) => {
    expect(normalize(typed)).toBeNull();
  });
});
