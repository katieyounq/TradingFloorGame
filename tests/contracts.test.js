import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as contract from '../src/contracts.js';

test('src/contracts.js imports and every re-exported name is defined', () => {
  // Names listed in the contract's export statements, read from the file so a new export is checked too.
  const source = readFileSync(new URL('../src/contracts.js', import.meta.url), 'utf8');
  const names = [...source.matchAll(/export\s*\{([^}]*)\}/g)]
    .flatMap((match) => match[1].split(','))
    .map((part) => part.trim().split(/\s+as\s+/).pop())
    .filter(Boolean);
  assert.ok(names.length >= 50, `${names.length} names`);
  for (const name of names) assert.notEqual(contract[name], undefined, name);
  assert.deepEqual(Object.keys(contract).sort(), [...names].sort());
});
