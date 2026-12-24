'use strict';
// MWSのNode.jsサイト用の起動ファイル。手元で試すだけなら、index.htmlを直接開けばよい。
const { createServer } = require('./server.js');

const port = Number(process.env.PORT || process.env.SERVER_PORT || 3000), host = process.env.HOST || '0.0.0.0';
createServer().listen(port, host, () => console.log(`VOCALINK BPM CHECK: ポート ${port} で配信中`));
