# VOCALINK BPM CHECK（デモ版）

歌い手やMIX師が、曲の音声ファイルからBPMとキーをブラウザで調べるツールです。歌ってみた用のインスト（オフボーカル音源）を探す検索リンクも作れます。

## 使い方

`index.html` をブラウザで開きます。ビルドもサーバーも不要です。音声ファイルがないときは「サンプルで試す」を使えます。

音声ファイル、判定結果、履歴は外部へ送信しません。`index.html` のContent Security Policyで `fetch` などの通信も禁止しています。例外は、利用者が検索リンクなどを押して外部サイトを開いたときだけです。このとき検索語が相手のサイトへ渡ります。

## ファイル

| ファイル | 役割 |
|---|---|
| `index.html` / `style.css` | 画面。`style.css` の先頭にデザイントークンがある |
| `app.js` | 画面の操作、再生、履歴 |
| `analysis.js` | BPMとキーの解析、比較、サンプル生成（ブラウザとNode.jsの両方で動作） |
| `song-tools.js` | 検索リンクの生成、コピー用の文章、CSV、JSON（同上） |
| `index.js` / `server.js` | MWSで画面のファイルを配信する。音声や記録は受け取らない |
| `analysis.test.js` / `server.test.js` | テスト |

## テスト

```bash
node --test
```

リポジトリの一番上で実行します。Node.js 22で確認しています。`npm install` は不要です。

## 解析の方法と制限

- BPM: 24の帯域で音の立ち上がりを調べ、自己相関の重なりから40〜220 BPMの候補を選びます。候補どうしが並んだときは、120 BPMに近いほうを優先します。
- キー: 60〜2000 Hzの音の山から12音の強さを求め、Krumhansl-Kesslerのキープロファイルと相関を取ります。曲全体のピッチのずれは補正します。
- 原曲とインストのキーは、12音の強さの並びを半音ずつずらして比べます。キー名の判定が平行調と入れ替わっても、ずれを測れます。
- ％は候補どうしを比べた目安で、正解率ではありません。
- 途中でテンポや調が変わる曲は、1つの値では表せません。範囲を指定して調べてください。
- 開けるファイル形式はブラウザによって違います。1ファイル300MBまでです。
- 履歴は `localStorage` に保存します。音声は保存しません。

設定値は `analysis.js` 先頭の `SETTINGS`、検索先のURLは `song-tools.js` の `SITES` にあります。

## 公開（MWS）

**正式な公開は代表者の承認後に行います。**

SiteGuard、VOCAL CHECKと同じく、Node.js（18以降）のサイトとして動かします。サーバーは決まった画面のファイルを返すだけで、データベース、環境変数、`npm install` は不要です。

1. MWSのNode.jsサイトで、このリポジトリの `main` ブランチを配信元にする。
2. 起動ファイルを `index.js` にする（起動コマンドを書く場合は `npm start`）。`server.js` でも動く。`app.js` は画面用なので指定しない。
3. 起動ログに「VOCALINK BPM CHECK: ポート … で配信中」と出ることを確認する。
4. HTTPSで開き、サンプル2種類の判定と、開発者ツールのネットワーク欄に外部への通信がないことを確認する。
5. 独自ドメインは `bpm-check.vocalink-team.com`。MWSでドメインを追加し、表示された所有確認用のTXT（`_mrtcloud-verify.bpm-check`）をCloudflareに登録する。CNAMEは `wghub.puratya.com` 向け（DNSのみ）。
6. 正式に公開するときは、`index.html` の `noindex` を外すか決め、公式サイト、SiteGuard、VOCAL CHECKのサービス切り替えにもリンクを足す。

待ち受けるポートは `PORT`、なければ `SERVER_PORT`、それもなければ3000です。画面のファイルを増やしたときは、`server.js` の `ASSETS` にも足してください。

更新は `main` に反映してMWSで再デプロイ、取り消しは対象コミットのrevertで行います。502になるときは、サイトが起動しているかとログを確認してください。

MWSの管理画面の項目名は、リポジトリの資料では確認できていません。Node.jsのサイトなので `.htaccess` は使いません。

## 見た目

- ヘッダー: SiteGuardの `src/views.js`（`layout`、`LOGO`、`SWITCH`）と `public/style.css`（`.top`、`.nav`、`.brand`、`.site-switch`）
- フッターとUI: 公式サイトの `site.css`（`:root`、`.btn`、`.card`、`.kicker`、`.sec-head`、`.footer-grid`）と `index.html`

CSSは読み込まず書き写しているため、元のデザインを変えたときはこちらも直してください。
