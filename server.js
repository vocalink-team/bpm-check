'use strict';
// 画面のファイルを配信するだけのサーバー。音声や記録は受け取らず、何も保存しない。
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const HTML = 'text/html; charset=utf-8', JS = 'text/javascript; charset=utf-8', CSS = 'text/css; charset=utf-8';
// ここに書いたファイルだけを公開する(.envや.gitなどが外から読まれないようにする)
const ASSETS = { 'style.css': CSS, 'analysis.js': JS, 'song-tools.js': JS, 'app.js': JS };
const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer'
};

function createServer() {
  const read = (name) => fs.readFileSync(path.join(__dirname, name));
  const files = new Map();
  let html = read('index.html').toString('utf8');
  for (const [name, type] of Object.entries(ASSETS)) {
    const body = read(name);
    files.set(`/${name}`, { body, type, cache: 'public, max-age=604800' });
    // 中身から作った目印をURLに付け、更新後に古いファイルがブラウザに残らないようにする
    html = html.replace(`="${name}"`, `="${name}?v=${createHash('sha256').update(body).digest('hex').slice(0, 10)}"`);
  }
  const page = { body: Buffer.from(html), type: HTML, cache: 'no-cache' };
  files.set('/', page).set('/index.html', page).set('/healthz', { body: Buffer.from('ok'), type: 'text/plain', cache: 'no-store' });

  return http.createServer((req, res) => {
    const send = (status, { body, type, cache }, extra) => {
      res.writeHead(status, { ...HEADERS, 'Content-Type': type, 'Content-Length': body.length, 'Cache-Control': cache, ...extra });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    const message = (text) => ({ body: Buffer.from(text), type: 'text/plain; charset=utf-8', cache: 'no-store' });
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, message('この操作は受け付けていません。'), { Allow: 'GET, HEAD', Connection: 'close' });
    const file = files.get(req.url.split('?')[0]);
    return file ? send(200, file) : send(404, message('ページが見つかりません。'));
  });
}

function start() {
  const port = Number(process.env.PORT || process.env.SERVER_PORT || 3000), host = process.env.HOST || '0.0.0.0';
  return createServer().listen(port, host, () => console.log(`VOCALINK BPM CHECK: ポート ${port} で配信中`));
}

module.exports = { createServer, start, ASSETS };

// 起動ファイルにindex.jsとserver.jsのどちらを指定されても動くようにする
if (require.main === module) start();
