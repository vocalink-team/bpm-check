'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');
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

for (const file of ['index.js', 'server.js']) {
  test(`${file}を起動ファイルにしても配信が始まる`, { timeout: 10000 }, async (t) => {
    const port = file === 'index.js' ? 18471 : 18472, env = { ...process.env, SERVER_PORT: String(port), HOST: '127.0.0.1' };
    delete env.PORT;
    const child = spawn(process.execPath, [path.join(__dirname, file)], { env });
    t.after(() => child.kill());
    const [log] = await once(child.stdout, 'data');
    assert.match(String(log), new RegExp(`ポート ${port} で配信中`));
    assert.equal(await (await fetch(`http://127.0.0.1:${port}/healthz`)).text(), 'ok');
  });
}
