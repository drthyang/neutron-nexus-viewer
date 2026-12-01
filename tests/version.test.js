import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

import { createServer } from '../agent/server.js';

// package.json is the version's one source.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const { version } = JSON.parse(read('package.json'));

test('the version is 0.MINOR.PATCH, with -dev.0 between releases, and the lock file has the same', () => {
  assert.match(version, /^0\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-dev\.0)?$/);
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(lock.version, version);
  assert.equal(lock.packages[''].version, version);
});

test('the MCP server reports the version', async () => {
  const client = new Client({ name: 'test', version: '0' }), [a, b] = InMemoryTransport.createLinkedPair();
  await createServer().connect(a);
  await client.connect(b);
  try { assert.equal(client.getServerVersion().version, version); } finally { await client.close(); }
});

test('the changelog has an Unreleased section, and a dated heading for a version without the dev suffix', () => {
  const log = read('CHANGELOG.md');
  assert.match(log, /^## \[Unreleased\]$/m);
  const dated = [...log.matchAll(/^## \[(\d+\.\d+\.\d+)\] — \d{4}-\d{2}-\d{2}$/gm)].map((m) => m[1]);
  if (!version.includes('-')) assert.ok(dated.includes(version), `no dated heading for ${version}`);
  else assert.ok(!dated.includes(version.split('-')[0]), `${version} is already released`);
});
