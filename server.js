'use strict';
// 画面のファイルを配信し、同意した人の判定用の数値だけをデータベースへ渡すサーバー。
// 音声、曲名、IPアドレスは受け取らないか捨て、ここには何も保存しない。
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const HTML = 'text/html; charset=utf-8', JS = 'text/javascript; charset=utf-8', CSS = 'text/css; charset=utf-8';
// ここに書いたファイルだけを公開する(.envや.gitなどが外から読まれないようにする)
const ASSETS = { 'style.css': CSS, 'analysis.js': JS, 'song-tools.js': JS, 'app.js': JS };
const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer'
};

// 公式サイトの画面にも書かれている公開用のキー。追加専用の関数(supabase.sql)しか呼べず、読み出しはできない
const STORE_URL = process.env.SUPABASE_URL || 'https://qvxoxrzvxyyribqjnpkb.supabase.co';
const STORE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_1zOA0YpTtJkNYsmm4zXxsA_wSJpdHKe';
const MAX_BODY = 16384, MAX_PER_MINUTE = 60;

/** 決めた項目と形だけを取り出す。知らない項目(曲名など)は捨て、形が違えばnull */
function cleanReport(input) {
  const KEY = /^[A-G][♭#]?(メジャー|マイナー)$/, LEVEL = ['high', 'mid', 'low', 'none'];
  const num = (v, lo, hi) => { if (typeof v !== 'number' || !(v >= lo && v <= hi)) throw new Error('数値'); return v; };
  const one = (v, list) => { if (!list.includes(v)) throw new Error('選択'); return v; };
  const list = (v, max, f, min = 0) => { if (!Array.isArray(v) || v.length > max || v.length < min) throw new Error('配列'); return v.map(f); };
  const text = (v, re) => { if (typeof v !== 'string' || !re.test(v)) throw new Error('文字'); return v; };
  try {
    const d = input.data, t = input.truth || {}, truth = {};
    if (t.bpm != null) truth.bpm = num(t.bpm, 30, 300);
    if (t.key != null) truth.key = text(t.key, KEY);
    return {
      p_id: text(input.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
      p_truth: Object.keys(truth).length ? truth : null,
      p_data: {
        version: num(d.version, 1, 999), from: one(d.from, ['file', 'tab', 'mic']), role: one(d.role, ['original', 'inst']),
        range: list(d.range, 2, (v) => num(v, 0, 1e6), 2),
        bpm: list(d.bpm, 3, ([b, s]) => [num(b, 1, 999), num(s, 0, 100)]), bpmLevel: one(d.bpmLevel, LEVEL),
        key: list(d.key, 3, ([k, s]) => [text(k, KEY), num(s, 0, 100)]), keyLevel: one(d.keyLevel, LEVEL), tuning: num(d.tuning, -100, 100),
        chroma: list(d.chroma, 12, (v) => num(v, 0, 1), 12), octaves: list(d.octaves, 6, (o) => list(o, 12, (v) => num(v, 0, 999), 12), 6),
        ...(d.acf == null ? {} : { rate: num(d.rate, 0, 1000), acf: text(d.acf, /^[0-9a-z]{0,2400}$/) }), fps: num(d.fps, 1, 1000)
      }
    };
  } catch (e) { return null; }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size <= MAX_BODY) parts.push(c); });
    req.on('end', () => resolve(size > MAX_BODY ? null : Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });
}

async function saveReport(report) {
  const res = await fetch(`${STORE_URL}/rest/v1/rpc/submit_bpm_report`, {
    method: 'POST', headers: { apikey: STORE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(report), signal: AbortSignal.timeout(8000)
  });
  await res.arrayBuffer();
  if (!res.ok) throw new Error(`保存先の応答 ${res.status}`);
}

function createServer({ save = saveReport } = {}) {
  let recent = [];
  async function receive(req) {
    // ほかのサイトの画面から送らせない
    if (!/^application\/json\b/.test(req.headers['content-type'] || '') || !['same-origin', undefined].includes(req.headers['sec-fetch-site'])) return 403;
    const now = Date.now();
    recent = recent.filter((t) => now - t < 60000);
    if (recent.length >= MAX_PER_MINUTE) return 429;
    recent.push(now);
    const body = await readBody(req);
    if (body === null) return 413;
    let input = null;
    try { input = JSON.parse(body); } catch (e) { /* 下で断る */ }
    const report = input && cleanReport(input);
    if (!report) return 400;
    await save(report);
    return 204;
  }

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
    if (req.method === 'POST' && req.url === '/report') {
      return receive(req).catch((e) => { console.error('判定用の数値を保存できませんでした:', e.message); return 502; })
        .then((status) => { res.writeHead(status, { ...HEADERS, 'Cache-Control': 'no-store', ...(req.complete ? {} : { Connection: 'close' }) }); res.end(); });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, message('この操作は受け付けていません。'), { Allow: 'GET, HEAD', Connection: 'close' });
    const file = files.get(req.url.split('?')[0]);
    return file ? send(200, file) : send(404, message('ページが見つかりません。'));
  });
}

function start() {
  const port = Number(process.env.PORT || process.env.SERVER_PORT || 3000), host = process.env.HOST || '0.0.0.0';
  return createServer().listen(port, host, () => console.log(`VOCALINK BPM CHECK: ポート ${port} で配信中`));
}

module.exports = { createServer, cleanReport, start, ASSETS };

// 起動ファイルにindex.jsとserver.jsのどちらを指定されても動くようにする
if (require.main === module) start();
