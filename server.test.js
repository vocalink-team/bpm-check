'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createServer, ASSETS } = require('./server.js');

test('画面のファイルだけを配信し、ほかは見せない', async (t) => {
  const server = createServer().listen(0, '127.0.0.1');
  t.after(() => { server.close(); server.closeAllConnections(); });
  await once(server, 'listening');
  const get = (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options);

  const page = await get('/'), html = await page.text();
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(page.headers.get('content-security-policy'), /connect-src 'none'/);
  for (const [name, type] of Object.entries(ASSETS)) {
    const url = html.match(new RegExp(`"(${name.replace('.', '\\.')}\\?v=[0-9a-f]{10})"`))[1], res = await get(`/${url}`);
    await res.arrayBuffer();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), type);
  }
  for (const path of ['/server.js', '/index.js', '/package.json', '/README.md', '/.env', '/.git/config', '/%2e%2e/etc/passwd', '/constructor']) {
    const res = await get(path);
    await res.arrayBuffer();
    assert.equal(res.status, 404, path);
  }
  assert.equal((await get('/', { method: 'POST', body: 'x' })).status, 405);
});
