'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const A = require('../analysis.js');
const { setup } = require('./mock.js');
const { cleanReport } = require('../server/report.js');

test('判定用の数値は、ログイン中の人からだけ受け取り、決めた項目だけを保存先へ渡す', async (t) => {
  const saved = [], s = await setup({ save: async (r) => { saved.push(r); } }); t.after(s.close);
  const c = s.client(), id = '3f2b8c1e-5d4a-4b6f-9a7e-0c1d2e3f4a5b';
  const data = JSON.parse(A.report(await A.analyze(A.generateSample('a90')), { song: '未公開の曲.wav', from: 'file', role: 'original' }));
  const post = async (who, body, headers = {}) => (await fetch(`${s.base}/report`, { method: 'POST', headers: { 'content-type': 'application/json', origin: s.base, cookie: [...who.jar].map((x) => x.join('=')).join('; '), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) })).status;

  assert.equal(await post(c, { id, data }), 401, 'ログインしていない');
  await c.register('user-77');
  assert.equal(await post(c, { id, data }, { origin: 'https://evil.example' }), 403);
  assert.equal(await post(c, { id, data }, { 'content-type': 'text/plain' }), 415);
  assert.equal(saved.length, 0);
  assert.equal(await post(c, { id, data: { ...data, email: 'a@example.com' }, truth: { bpm: 90, key: 'Aマイナー', memo: 'x' }, extra: 1 }), 204);
  assert.deepEqual(saved[0].p_truth, { bpm: 90, key: 'Aマイナー' });
  assert.equal(saved[0].p_data.acf, data.acf);
  assert.doesNotMatch(JSON.stringify(saved[0]), /未公開|example|memo|extra|user-77/);

  for (const bad of ['{', 'null', '[]', {}, { id, data: { ...data, chroma: ['x'] } }, { id: '1', data }, { id, data, truth: { key: '<b>' } }, { id, data: { ...data, bpm: [null] } }]) assert.equal(await post(c, bad), 400, JSON.stringify(bad).slice(0, 40));
  assert.equal(await post(c, 'x'.repeat(20000)), 413);
  assert.equal(saved.length, 1);
  for (let i = 0; i < 20; i++) await post(c, { id, data });
  assert.equal(await post(c, { id, data }), 429);
  const other = s.client(); await other.register('user-78');
  assert.equal(await post(other, { id, data }), 204, 'ほかの人には影響しない');
  assert.equal(cleanReport({ id, data: { ...data, acf: undefined } }).p_data.acf, undefined);
});

for (const [i, file] of ['index.js', 'server.js'].entries()) {
  test(`${file}を起動ファイルにしても始まり、設定前は準備中の画面だけを出す`, { timeout: 10000 }, async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-')), port = 18471 + i;
    const env = { ...process.env, SERVER_PORT: String(port), HOST: '127.0.0.1', DB_PATH: path.join(dir, 'x.db'), VOCALINK_CLIENT_ID: '', VOCALINK_CLIENT_SECRET: '' };
    delete env.PORT;
    const child = spawn(process.execPath, [path.join(__dirname, '..', file)], { env });
    t.after(async () => { child.kill(); await once(child, 'exit'); fs.rmSync(dir, { recursive: true }); });
    const [log] = await once(child.stdout, 'data');
    assert.match(String(log), new RegExp(`ポート ${port} で配信中`));
    assert.equal(await (await fetch(`http://127.0.0.1:${port}/healthz`)).text(), 'ok');
    const top = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(top.status, 503); assert.match(await top.text(), /準備中/);
  });
}
