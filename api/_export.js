// Excel dla księgowości z raportów sprzedaży i rozliczeń (dane są już bez danych osobowych kupujących).
import ExcelJS from 'exceljs';
const cents = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const when = (s) => (/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s) ? new Date(`${s.replace(' ', 'T')}Z`) : null); // zegar Kauflandu, bez przeliczania strefy
const TYPES = { 'Freigabe Verkaufserlös': 'Rozliczenie sprzedaży', 'Storno Freigabe Verkaufserlös': 'Cofnięcie rozliczenia', Erstattung: 'Zwrot pieniędzy klientowi', Payout: 'Wypłata na konto' };
const PAYOUT = { released: 'rozliczone', outstanding: 'oczekuje', aborted: 'przerwane', retracted: 'cofnięte' };
const STATUS = { received: 'dostarczone', sent: 'wysłane', open: 'nowe', in_fulfilment: 'w realizacji', cancelled: 'anulowane', returned: 'zwrócone' };
const NUM = '#,##0.00'; const DATE = 'yyyy-mm-dd hh:mm';

function table(wb, name, cols, data) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }], pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:1' } });
  ws.columns = cols.map(([header, width, numFmt]) => ({ header, width, style: numFmt ? { numFmt } : {} }));
  data.forEach((r) => ws.addRow(r));
  const h = ws.getRow(1); h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.height = 32;
  h.alignment = { wrapText: true, vertical: 'middle' };
  h.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } }; });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, data.length + 1), column: cols.length } };
  return ws;
}

export async function workbook({ sales, bookings, num }) {
  const wb = new ExcelJS.Workbook(); wb.creator = 'Konektor Kaufland';
  const sum = wb.addWorksheet('Podsumowanie', { pageSetup: { paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  sum.columns = [{ width: 50 }, { width: 14 }, { width: 18 }, { width: 18 }, { width: 18 }];
  const title = (t) => { sum.addRow([]); const r = sum.addRow([t]); r.font = { bold: true, size: 13 }; return r; };
  const head = (a) => { const r = sum.addRow(a); r.font = { bold: true }; r.eachCell((c) => { c.border = { bottom: { style: 'thin' } }; }); };
  sum.addRow(['Kaufland – transakcje']).font = { bold: true, size: 16 };
  const f = (formula, result) => ({ formula, result });
  const period = (m) => { const v = (m.parameters || []).filter((p) => /from|to$/.test(p.name)).map((p) => String(p.value).slice(0, 10)); return v.length ? v.join(' – ') : ''; };
  const info = (m) => `Rynek: ${m.storefront}, okres: ${period(m)}, raport nr ${m.id_report}, stan na ${m.date_requested}`;

  if (sales) {
    const at = (n) => { const i = sales.header.indexOf(n); if (i < 0) throw new Error(`Raport sprzedaży nie ma kolumny "${n}"`); return i; };
    const [d, o, u, e, t, sku, p, sh, st, c, rs, ps, co, v] = ['date_inserted', 'order_number', 'id_order_unit', 'ean', 'title_item', 'offer_id', 'price', 'shipping_charges', 'unit_status', 'cancel_status', 'return_status', 'payout_status', 'shipping.country', 'vat'].map(at);
    const data = sales.rows.map((r) => {
      const gross = cents(((num(r[p]) ?? 0) + (num(r[sh]) ?? 0)) / 100); const vat = num(r[v]);
      const net = vat === null ? null : cents(gross / (1 + vat / 100));
      return [when(r[d]), r[o], r[u], r[e], r[sku], r[t], r[co], r[c] === 'not_cancelled' ? 'nie' : 'tak', STATUS[r[st]] || r[st], r[rs] === 'not_returned' ? 'nie' : r[rs], PAYOUT[r[ps]] || r[ps], vat, gross, net, net === null ? null : cents(gross - net)];
    }).sort((a, b) => a[0] - b[0]);
    table(wb, 'Sprzedaż', [['Data zamówienia', 17, DATE], ['Nr zamówienia', 14], ['ID pozycji', 19], ['EAN', 16], ['SKU', 32], ['Produkt', 55], ['Kraj dostawy', 10], ['Anulowane', 11], ['Status', 14], ['Zwrot', 10], ['Rozliczenie', 13], ['VAT %', 8, '0.##'], ['Brutto EUR', 12, NUM], ['Netto EUR', 12, NUM], ['VAT EUR', 12, NUM]], data);
    const n = data.length + 1; const S = (k) => `'Sprzedaż'!$${k}$2:$${k}$${n}`;
    title('Sprzedaż (według daty zamówienia)'); sum.addRow([info(sales.meta)]);
    head(['', 'Pozycje', 'Brutto EUR', 'Netto EUR', 'VAT EUR']);
    for (const [label, flag] of [['Sprzedaż bez anulacji', 'nie'], ['Anulowane', 'tak']]) {
      const x = data.filter((r) => r[7] === flag); const tot = (i) => cents(x.reduce((a, r) => a + (r[i] || 0), 0));
      sum.addRow([label, f(`COUNTIF(${S('H')},"${flag}")`, x.length), ...[['M', 12], ['N', 13], ['O', 14]].map(([k, i]) => f(`SUMIF(${S('H')},"${flag}",${S(k)})`, tot(i)))]);
    }
    title('Sprzedaż bez anulacji według kraju dostawy i stawki VAT'); head(['Kraj / stawka', 'Pozycje', 'Brutto EUR', 'Netto EUR', 'VAT EUR']);
    const keys = [...new Set(data.filter((r) => r[7] === 'nie').map((r) => JSON.stringify([r[6], r[11]])))].map((x) => JSON.parse(x));
    for (const [country, vat] of keys) {
      const x = data.filter((r) => r[7] === 'nie' && r[6] === country && r[11] === vat); const tot = (i) => cents(x.reduce((a, r) => a + (r[i] || 0), 0));
      const cond = `${S('H')},"nie",${S('G')},"${String(country).replace(/"/g, '')}",${S('L')},${vat === null ? '""' : vat}`;
      sum.addRow([`${country || 'brak kraju'} / ${vat === null ? 'brak stawki' : `${vat}%`}`, f(`COUNTIFS(${cond})`, x.length), ...[['M', 12], ['N', 13], ['O', 14]].map(([k, i]) => f(`SUMIFS(${S(k)},${cond})`, tot(i)))]);
    }
  }

  if (bookings) {
    const at = (n) => { const i = bookings.header.indexOf(n); if (i < 0) throw new Error(`Raport rozliczeń nie ma kolumny "${n}"`); return i; };
    const [ty, d, tx, od, o, a, b, g, fe, fp, sku, t, co] = ['booking_type', 'booking_date', 'booking_text', 'order_date', 'order_number', 'amount', 'balance', 'sum_price_gross', 'fee_gross', 'fee_%', 'offer_id', 'title_item', 'shipping.country'].map(at);
    // Przy cofnięciu Kaufland podaje cenę i prowizję na plusie, więc odwracamy znak. Przy zwrocie i wypłacie nie zmieniają się.
    const sign = { 'Freigabe Verkaufserlös': 1, 'Storno Freigabe Verkaufserlös': -1 };
    const data = bookings.rows.map((r) => {
      const s = sign[r[ty]] || 0;
      return [when(r[d]), TYPES[r[ty]] || r[ty], r[o], when(r[od]), r[co], r[sku], r[t], s ? num(r[fp]) : null, s ? cents(s * num(r[g])) : null, s ? cents(-s * num(r[fe])) : null, num(r[a]), num(r[b]), r[tx]];
    });
    table(wb, 'Rozliczenia', [['Data księgowania', 17, DATE], ['Typ', 27], ['Nr zamówienia', 14], ['Data zamówienia', 17, DATE], ['Kraj dostawy', 10], ['SKU', 32], ['Produkt', 45], ['Prowizja %', 10, '0.##'], ['Sprzedaż brutto EUR', 14, NUM], ['Prowizja EUR', 12, NUM], ['Kwota EUR', 12, NUM], ['Saldo EUR', 12, NUM], ['Opis Kaufland', 70]], data);
    const n = data.length + 1; const R = (k) => `'Rozliczenia'!$${k}$2:$${k}$${n}`;
    title('Rozliczenia (według daty księgowania)'); sum.addRow([info(bookings.meta)]);
    head(['Typ operacji', 'Pozycje', 'Sprzedaż brutto EUR', 'Prowizja EUR', 'Kwota EUR']);
    const first = sum.rowCount + 1; const tot = (x, i) => cents(x.reduce((q, r) => q + (r[i] || 0), 0));
    for (const type of [...new Set(data.map((r) => r[1]))]) {
      const x = data.filter((r) => r[1] === type);
      sum.addRow([type, f(`COUNTIF(${R('B')},"${type}")`, x.length), ...[['I', 8], ['J', 9], ['K', 10]].map(([k, i]) => f(`SUMIF(${R('B')},"${type}",${R(k)})`, tot(x, i)))]);
    }
    const last = sum.rowCount;
    const r = sum.addRow(['Razem', f(`SUM(B${first}:B${last})`, data.length), ...[['C', 8], ['D', 9], ['E', 10]].map(([k, i]) => f(`SUM(${k}${first}:${k}${last})`, tot(data, i)))]);
    r.font = { bold: true }; r.eachCell((c) => { c.border = { top: { style: 'thin' } }; });
  }
  title('Uwagi');
  for (const x of ['Kwoty w EUR. Netto i VAT w arkuszu Sprzedaż są wyliczone z ceny brutto i stawki VAT podanej przez Kaufland.',
    'Sprzedaż i rozliczenia to różne daty: Kaufland zwalnia środki z opóźnieniem, więc sum nie należy porównywać wprost.',
    'Dane osobowe kupujących zostały usunięte.']) sum.addRow([x]);
  sum.eachRow((r) => { [3, 4, 5].forEach((i) => { r.getCell(i).numFmt = NUM; }); });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
