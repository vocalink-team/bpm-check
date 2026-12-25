'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const A = require('./analysis.js');
const { createServer, cleanReport, ASSETS } = require('./server.js');

test('画面のファイルだけを配信し、ほかは見せない', async (t) => {
  const server = createServer().listen(0, '127.0.0.1');
  t.after(() => { server.close(); server.closeAllConnections(); });
  await once(server, 'listening');
  const get = (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options);

  const page = await get('/'), html = await page.text();
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(page.headers.get('content-security-policy'), /connect-src 'self'/);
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

test('判定用の数値は、決めた項目だけを保存先へ渡す', async (t) => {
  const saved = [], server = createServer({ save: async (r) => { saved.push(r); } }).listen(0, '127.0.0.1');
  t.after(() => { server.close(); server.closeAllConnections(); });
  await once(server, 'listening');
  const sound = A.generateSample('a90'), id = '3f2b8c1e-5d4a-4b6f-9a7e-0c1d2e3f4a5b';
  const data = JSON.parse(A.report(await A.analyze(sound), { song: '未公開の曲.wav', from: 'file', role: 'original' }));
  const post = async (body, headers = {}) => (await fetch(`http://127.0.0.1:${server.address().port}/report`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) })).status;

  assert.equal(await post({ id, data: { ...data, email: 'a@example.com' }, truth: { bpm: 90, key: 'Aマイナー', memo: 'x' }, extra: 1 }), 204);
  assert.deepEqual(saved[0].p_truth, { bpm: 90, key: 'Aマイナー' });
  assert.equal(saved[0].p_data.acf, data.acf);
  assert.doesNotMatch(JSON.stringify(saved[0]), /未公開|example|memo|extra/);

  for (const bad of ['{', 'null', '[]', {}, { id, data: { ...data, chroma: ['x'] } }, { id: '1', data }, { id, data, truth: { key: '<b>' } }, { id, data: { ...data, bpm: [null] } }]) assert.equal(await post(bad), 400, JSON.stringify(bad).slice(0, 40));
  assert.equal(await post('x'.repeat(20000)), 413);
  assert.equal(await post({ id, data }, { 'Content-Type': 'text/plain' }), 403);
  assert.equal(saved.length, 1);
  for (let i = 0; i < 60; i++) await post({ id, data });
  assert.equal(await post({ id, data }), 429);
  assert.equal(cleanReport({ id, data: { ...data, acf: undefined } }).p_data.acf, undefined);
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
