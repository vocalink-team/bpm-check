'use strict';
// 同意した人の判定用の数値を確かめて、データベースへ渡す。
// 音声、曲名、IPアドレスは受け取らないか捨てる。利用者番号も渡さないので、誰が送ったかは残らない。

// 公式サイトの画面にも書かれている公開用のキー。追加専用の関数(supabase.sql)しか呼べず、読み出しはできない
const STORE_URL = process.env.SUPABASE_URL || 'https://qvxoxrzvxyyribqjnpkb.supabase.co';
const STORE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_1zOA0YpTtJkNYsmm4zXxsA_wSJpdHKe';
const MAX_BODY = 16384;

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

module.exports = { cleanReport, readBody, saveReport };
