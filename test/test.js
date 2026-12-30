// Test całej ścieżki na udawanym Kauflandzie. Uruchom: npm test
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
const KEY = 'k'.repeat(64);
Object.assign(process.env, { BASE_URL: 'http://127.0.0.1:8799', CONNECTOR_PASSWORD: 'haslo-testowe-123456', TOKEN_SECRET: 's'.repeat(40), KAUFLAND_CLIENT_KEY: 'c'.repeat(32), KAUFLAND_SECRET_KEY: KEY });
delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
const { default: handler, signature, parseCsv, num, strip, dropPrivate, addBookingType } = await import('../api/index.js');

// Oficjalny przykład z dokumentacji (klucz przykładowy, nie prawdziwy)
assert.equal(signature('POST', 'https://sellerapi.kaufland.com/v2/units/', '', 1411055926, 'a7d0cb1da1ddbc86c96ee5fedd341b7d8ebfbb2f5c83cfe0909f4e57f05dd403'),
  'da0b65f51c0716c1d3fa658b7eaf710583630a762a98c9af8e9b392bd9df2e2a');
for (const [a, b] of [['1.234,56', 1234.56], ['1,234.56', 1234.56], ['-3,5', -3.5], ['12.90 €', 12.9], ['abc', null], ['', null], ['1.234.567', 1234567]]) assert.equal(num(a), b, a);
assert.deepEqual(parseCsv('\uFEFFa;b\r\n"x;1";"y ""q""\nz"\r\n'), { header: ['a', 'b'], rows: [['x;1', 'y "q"\nz']] });
assert.deepEqual(strip({ id: 1, buyer: { email: 'x' }, units: [{ shipping_address: {}, price: 5 }] }), { id: 1, units: [{ price: 5 }] });

assert.deepEqual(dropPrivate({ header: ['price', 'shipping_charges', 'buyer.email', 'shipping.street', 'shipping.country', 'billing.last_name'], rows: [['1', '2', 'a', 'b', 'DE', 'c']] }), { header: ['price', 'shipping_charges', 'shipping.country'], rows: [['1', '2', 'DE']] });
assert.deepEqual(addBookingType({ header: ['booking_date', 'booking_text'], rows: [['2026-12-09 10:12:40', 'Freigabe Verkaufserlös zu Bestell-Nr. MB1/3 Gillette'], ['2026-12-09 1', 'Erstattung Bestell-Nr. MF1'], ['2026-12-10 1', 'Payout']] }).rows.map((r) => r.slice(0, 2)),
  [['Freigabe Verkaufserlös', '2026-12-09'], ['Erstattung', '2026-12-09'], ['Payout', '2026-12-10']]);

const seen = []; let status = 'NEW'; let fileUrl = 'https://www.kaufland.de/report_files/7/';
const real = globalThis.fetch;
globalThis.fetch = async (url, o = {}) => {
  if (url.startsWith('http://127.0.0.1')) return real(url, o);
  if (url.endsWith('/s.csv')) return new Response('date_inserted;order_number;id_order_unit;ean;title_item;offer_id;price;shipping_charges;unit_status;cancel_status;return_status;payout_status;shipping.country;vat;buyer.email\n2026-12-02 10:00:00;A;31456;590;P1;S1;2999;0;received;not_cancelled;not_returned;released;DE;19.00;tajne@x.pl\n2026-12-01 09:00:00;B;2;590;P1;S1;1000;0;open;cancelled;not_returned;aborted;DE;19.00;tajne@x.pl\n');
  if (url.endsWith('/b.csv')) return new Response('booking_date;booking_text;order_date;order_number;amount;balance;sum_price_gross;fee_gross;fee_%;offer_id;title_item;shipping.country\n2026-12-09 10:12:40;Freigabe Verkaufserlös zu Bestell-Nr. A/1 P;2026-11-23 13:20:35;A;26,09;26,09;29,99;3,90;13;S1;P1;DE\n2026-12-10 10:12:40;Storno Freigabe Verkaufserlös zu Bestell-Nr. A/1 P;2026-11-23 13:20:35;A;-26,09;0,00;29,99;3,90;13;S1;P1;DE\n2026-12-11 10:12:40;Erstattung Bestell-Nr. A;2026-11-23 13:20:35;A;-14,50;-14,50;29,99;3,90;13;S1;P1;DE\n');
  const h = o.headers; seen.push({ url, method: o.method, body: o.body, h });
  if (url.includes('report_files')) { assert.ok(!('shop-client-key' in h)); return new Response(Buffer.from('typ;kwota;opis\nVerkauf;1.000,50;ä\nProwizja;-100,25;b\nVerkauf;10,00;c\n', 'latin1')); }
  assert.equal(h['shop-signature'], crypto.createHmac('sha256', KEY).update([o.method, url, o.body || '', h['shop-timestamp']].join('\n')).digest('hex'));
  const p = new URL(url).pathname.replace('/v2', ''); const j = (d, c = 200) => new Response(JSON.stringify(d), { status: c });
  if (p === '/info/storefront') return j({ data: ['de', 'pl'] });
  if (p === '/reports') return j({ data: [{ id_report: 7, url: fileUrl, status }], pagination: { total: 1 } });
  if (o.method === 'POST') return j({ data: { id_report: 7 } }, 202);
  if (p === '/reports/7') return j({ data: { id_report: 7, status, url: fileUrl } });
  if (p === '/reports/8') return j({ data: { id_report: 8, status: 'DONE', storefront: 'de', date_requested: '2026-12-30 14:00:00', parameters: [{ name: 'date_from', value: '2026-12-01 00:00:00' }, { name: 'date_to', value: '2026-12-30 23:59:59' }], url: 'https://storage.googleapis.com/s.csv' } });
  if (p === '/reports/9') return j({ data: { id_report: 9, status: 'DONE', storefront: 'de', date_requested: '2026-12-30 14:00:00', parameters: [], url: 'https://storage.googleapis.com/b.csv' } });
  if (p === '/orders') return j({ data: [{ id_order: 'A1' }] });
  if (p === '/orders/A1') return j({ data: { id_order: 'A1', buyer: { email: 'jan@x.pl' } } });
  if (p === '/returns') return j({ message: 'bad signature' }, 401);
  return j({ data: [] });
};
const srv = http.createServer(handler).listen(8799, '127.0.0.1'); await new Promise((r) => srv.on('listening', r));
const B = 'http://127.0.0.1:8799'; const cb = 'https://claude.ai/api/mcp/auth_callback';
const post = (p, b, h = {}) => real(B + p, { method: 'POST', redirect: 'manual', body: b, headers: h });
assert.equal((await post('/mcp', '{}')).status, 401);
assert.equal((await post('/register', JSON.stringify({ redirect_uris: ['https://evil.example/cb'] }))).status, 400);
const { client_id } = await (await post('/register', JSON.stringify({ redirect_uris: [cb] }))).json();
const ver = crypto.randomBytes(32).toString('base64url');
const form = { client_id, redirect_uri: cb, response_type: 'code', code_challenge_method: 'S256', code_challenge: crypto.createHash('sha256').update(ver).digest('base64url'), state: 'x' };
assert.ok((await (await real(`${B}/authorize?${new URLSearchParams(form)}`)).text()).includes('Połącz Kaufland'));
assert.equal((await post('/authorize', new URLSearchParams({ ...form, password: 'zle' }))).status, 401);
const loc = (await post('/authorize', new URLSearchParams({ ...form, password: process.env.CONNECTOR_PASSWORD }))).headers.get('location');
const ex = { grant_type: 'authorization_code', code: new URL(loc).searchParams.get('code'), code_verifier: ver, client_id, redirect_uri: cb };
const tok = await (await post('/token', new URLSearchParams(ex))).json();
assert.equal((await post('/token', new URLSearchParams(ex))).status, 400);
let id = 0;
const rpc = async (method, params) => (await (await post('/mcp', JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }), { authorization: `Bearer ${tok.access_token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' })).json()).result;
const call = async (name, args = {}) => { const r = await rpc('tools/call', { name, arguments: args }); const t = r.content[0].text; return r.isError ? { error: t } : JSON.parse(t); };
const names = (await rpc('tools/list', {})).tools.map((t) => t.name);
assert.equal(names.length, 10);
assert.equal((await call('check_connection')).ok, true);
assert.match((await call('request_report', { type: 'sales' })).error, /wymaga date_from/);
assert.equal((await call('request_report', { type: 'bookings', storefront: 'de', date_from: '2026-11-01', date_to: '2026-11-30' })).id_report, 7);
const q = seen.at(-1); assert.equal(q.url, 'https://sellerapi.kaufland.com/v2/reports/bookings-new?storefront=de'); assert.equal(q.body, '{"date_from":"2026-11-01","date_to":"2026-11-30"}');
await call('request_report', { type: 'lost_buybox' }); assert.ok(!seen.at(-1).url.includes('?'));
assert.equal((await call('read_report', { id_report: 7 })).ready, false);
status = 'done';
const r = await call('read_report', { id_report: 7, limit: 2 });
assert.deepEqual([r.row_count, r.rows[0], r.next_offset], [3, ['Verkauf', '1.000,50', 'ä'], 2]);
const sum = await call('read_report', { id_report: 7, group_by: ['typ'], sum: ['kwota'] });
assert.equal(sum.total['suma kwota'], 910.25); assert.equal(sum.groups[0]['suma kwota'], 1010.5);
assert.match((await call('read_report', { id_report: 7, sum: ['brak'] })).error, /Nie ma kolumny/);
assert.match((await call('export_excel', { sales_report_id: 7 })).error, /inny typ/);
fileUrl = 'https://storage.googleapis.com/x/report_files/7.csv?X-Goog-Signature=a%2Fb'; assert.equal((await call('read_report', { id_report: 7 })).row_count, 3); assert.ok(seen.at(-1).url.endsWith('a%2Fb'));
fileUrl = 'https://kaufland.de.evil.example/report_files/7/'; assert.match((await call('read_report', { id_report: 7 })).error, /Nieoczekiwany adres/);
assert.ok(!JSON.stringify(await call('get_order', { id_order: 'A1' })).includes('jan@'));
await call('list_orders', { created_from: '2026-12-01' }); assert.ok(seen.at(-1).url.includes('ts_created_from_iso=2026-12-01T00%3A00%3A00Z'));
assert.match((await call('list_returns')).error, /odrzucił klucze/);
assert.ok(seen.every((x) => x.method !== 'POST' || new URL(x.url).pathname.startsWith('/v2/reports/')));
const link = await call('export_excel', { sales_report_id: 8, bookings_report_id: 9 });
assert.ok(link.url.startsWith(`${B}/export?t=`), JSON.stringify(link));
assert.equal((await real(link.url + 'x')).status, 403); assert.equal((await real(`${B}/export?t=${tok.access_token}`)).status, 403);
assert.ok((await call('read_report', { id_report: 8, columns: ['excel:9'] })).url.includes('/export?t='));
const xr = await real(link.url); assert.equal(xr.status, 200);
(await import('node:fs')).writeFileSync('/tmp/test.xlsx', Buffer.from(await xr.arrayBuffer()));
console.log('OK:', names.join(', ')); srv.close(); process.exit(0);
