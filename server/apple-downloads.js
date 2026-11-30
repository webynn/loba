import { gunzipSync } from 'node:zlib';
import { fail } from './security.js';

// Store one territory summary per complete daily report so reimports replace the day atomically.
export function dailyDownloads(buffer) {
  if (buffer[0] === 0x1f && buffer[1] === 0x8b) {
    try { buffer = gunzipSync(buffer, {maxOutputLength: 12 * 1024 * 1024}); }
    catch { throw fail(400, 'Invalid or oversized gzip report.'); }
  }
  const [header, ...lines] = buffer.toString('utf8').replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
  const columns = header.split('\t');
  const required = ['Apple Identifier','Product Type Identifier','Units','Country Code','Begin Date','End Date','Device'];
  if (!required.every(key => columns.includes(key))) throw fail(400, 'Choose an Apple daily Summary Sales Report.');
  let day, foundApp = false;
  const countries = {};
  for (const line of lines) {
    if (!line.trim()) continue;
    const values = line.split('\t');
    const get = key => values[columns.indexOf(key)]?.trim();
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(get('Begin Date'));
    if (!match || get('Begin Date') !== get('End Date')) throw fail(400, 'Choose a single daily report.');
    const date = match[3]+'-'+match[1]+'-'+match[2];
    const timestamp = Date.parse(date);
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0,10)!==date || day && day!==date) throw fail(400,'Choose a single daily report.');
    day = date;
    if (get('Apple Identifier') !== '6836552772') continue;
    foundApp = true;
    if (!['1','1F','1T'].includes(get('Product Type Identifier'))) continue;
    if (!['iPhone','iPad','iPod touch'].includes(get('Device'))) continue;
    const units = Number(get('Units'));
    const country = get('Country Code') || 'ZZ';
    if (!/^-?\d+$/.test(get('Units')) || !Number.isSafeInteger(units) || !/^[A-Z]{2}$/.test(country)) throw fail(400,'Invalid territory or units.');
    if (units > 0) countries[country] = (countries[country] || 0) + units;
  }
  if (!foundApp) throw fail(400, 'This report contains no CongoLingo records.');
  return {day,countries};
}
