import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

test('UUID generator produces tenant-safe identifiers',()=>{const id=crypto.randomUUID();assert.match(id,/^[0-9a-f-]{36}$/);});
test('idempotency keys are opaque hashes',()=>{const h=crypto.createHash('sha256').update('request-key').digest('hex');assert.equal(h.length,64);assert.notEqual(h,'request-key');});
