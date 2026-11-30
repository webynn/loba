import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {dailyDownloads} from '../server/apple-downloads.js';

const header = 'Apple Identifier\tProduct Type Identifier\tUnits\tCountry Code\tBegin Date\tEnd Date\tDevice';
function report(rows) {
  return Buffer.from([header,...rows.map(row=>row.join('\t'))].join('\r\n'));
}
const row = ['6836552772','1F','2','CD','11/27/2026','11/27/2026','iPhone'];
test('compressed Apple reports isolate CongoLingo first-time mobile downloads and sum each storefront',()=>{
  const data=report([row,row,[...row.slice(0,6),'iPad'],['123',...row.slice(1)],[row[0],'3F',...row.slice(2)],[...row.slice(0,6),'Desktop']]);
  assert.deepEqual(dailyDownloads(gzipSync(data)),{day:'2026-11-27',countries:{CD:6}});
});
test('invalid periods and unrelated reports cannot replace a stored day',()=>{
  assert.throws(()=>dailyDownloads(report([[...row.slice(0,5),'11/29/2026','iPad']])));
  assert.throws(()=>dailyDownloads(report([['123',...row.slice(1)]])));
});
