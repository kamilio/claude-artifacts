import test from 'node:test';
import assert from 'node:assert/strict';
import { artifactId, readArtifactFrame, frameRequest } from '../src/api.js';

const shortId = '1111111111111111111112';
const uuid = '00000000-0000-0000-0000-000000000001';
const shareKey = 'synthetic_share_key_1234';

test('artifact IDs accept UUIDs and decode Bitcoin Base58 short IDs', () => {
  assert.equal(artifactId('2ABFFAAA-149C-4A0A-A40B-F998CC4D2BD8'), '2abffaaa-149c-4a0a-a40b-f998cc4d2bd8');
  assert.equal(artifactId(shortId), uuid);
  assert.equal(artifactId('6HBMyHYyhDL6hCKmYD8vmu'), '2abffaaa-149c-4a0a-a40b-f998cc4d2bd8');
});

test('artifact URLs accept chat and code routes with short IDs or UUIDs', () => {
  for (const route of ['artifact', 'code/artifact']) {
    for (const id of [shortId, uuid]) {
      assert.equal(artifactId(`https://claude.ai/${route}/${id}`), uuid);
      assert.equal(artifactId(`https://claude.ai/${route}/${id}/?sk=${shareKey}`), uuid);
    }
  }
});

test('artifact URLs reject unrelated hosts, insecure transport, ports and credentials', () => {
  const invalid = [
    `http://claude.ai/artifact/${shortId}`,
    `https://example.com/artifact/${shortId}`,
    `https://claude.ai.example.com/artifact/${shortId}`,
    `https://claude.ai:8443/artifact/${shortId}`,
    `https://user@claude.ai/artifact/${shortId}`,
    `https://user:password@claude.ai/artifact/${shortId}`,
    `https://claude.ai/chat/${shortId}`,
    `https://claude.ai/artifact/${shortId}/extra`,
  ];
  for (const value of invalid) {
    assert.throws(() => artifactId(value), value);
  }
});

test('short artifact IDs reject invalid alphabet, lengths and 128-bit overflow', () => {
  for (const value of ['1'.repeat(21), '1'.repeat(23), 'z'.repeat(22), '0'.repeat(22), 'I'.repeat(22)]) {
    assert.throws(() => artifactId(value), value);
  }
});

test('read paths reject malformed share keys instead of dropping or forwarding them', async () => {
  for (const key of ['', 'short', 'x'.repeat(65), 'invalid/key_123456', 'invalid key_123456']) {
    const url = `https://claude.ai/artifact/${shortId}?sk=${encodeURIComponent(key)}`;
    await assert.rejects(readArtifactFrame(url), `share key ${JSON.stringify(key)}`);
  }
});

test('reads forward share keys and versions, validate versions, and redact errors', async () => {
  const originalFetch = globalThis.fetch;
  const originalToken = process.env.CLAUDE_ARTIFACTS_OAUTH_TOKEN;
  process.env.CLAUDE_ARTIFACTS_OAUTH_TOKEN = 'synthetic';
  const url = `https://claude.ai/artifact/${shortId}?sk=${shareKey}`;
  let response = () => Response.json({ ver: 'v123' });
  let requested;
  globalThis.fetch = async (url) => { requested = new URL(url); return response(); };
  try {
    assert.deepEqual(await readArtifactFrame(url, 'v123'), { id: uuid, response: { ver: 'v123' } });
    assert.equal(requested.pathname, `/api/frame/${uuid}`);
    assert.equal(requested.searchParams.get('sk'), shareKey);
    assert.equal(requested.searchParams.get('ver'), 'v123');
    await assert.rejects(readArtifactFrame(url, 'v124'), /requested version/);
    for (const status of [403, 409, 500]) {
      response = () => Response.json({ error: shareKey, conflict: true, live: shareKey }, { status });
      await assert.rejects(readArtifactFrame(url), error => {
        assert.ok(!error.message.includes(shareKey));
        assert.match(error.message, /\[redacted\]/);
        return true;
      });
    }
    response = () => new Response(shareKey, { status: 502 });
    await assert.rejects(readArtifactFrame(url), error => !error.message.includes(shareKey));
    response = () => Response.json({ error: 'Use the Share menu', reason: 'oauth_widen' }, { status: 403 });
    await assert.rejects(frameRequest('PATCH', `/api/frame/perm/${uuid}`, {}), error => {
      assert.equal(error.reason, 'oauth_widen');
      assert.match(error.message, /Use the Share menu/);
      return true;
    });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.CLAUDE_ARTIFACTS_OAUTH_TOKEN;
    else process.env.CLAUDE_ARTIFACTS_OAUTH_TOKEN = originalToken;
  }
});
