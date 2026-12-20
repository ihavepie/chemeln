import test from 'node:test';
import assert from 'node:assert/strict';

import { entryName, entryLetter } from '../src/lib/entryname.js';

test('entryName：默认 Entry {n}；{code} / {n} / {letter} 占位符', () => {
  assert.equal(entryName('', 'SJ-2-64', 0), 'Entry 1');
  assert.equal(entryName(undefined, 'SJ-2-64', 2), 'Entry 3');
  assert.equal(entryName('   ', 'SJ-2-64', 0), 'Entry 1');
  assert.equal(entryName('{code}{letter}', 'SJ-2-64', 0), 'SJ-2-64a');
  assert.equal(entryName('{code}{letter}', 'SJ-2-64', 2), 'SJ-2-64c');
  assert.equal(entryName('{code}-{n}', 'SJ-2-64', 1), 'SJ-2-64-2');
});

test('entryLetter：a…z、aa…', () => {
  assert.equal(entryLetter(0), 'a');
  assert.equal(entryLetter(25), 'z');
  assert.equal(entryLetter(26), 'aa');
  assert.equal(entryLetter(27), 'ab');
});
