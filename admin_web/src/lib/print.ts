// Printable documents (settlement statements and invoices). The browser's print dialog
// saves them as PDF, so no PDF library is bundled.

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
export { esc }

export function printDocument(title: string, bodyHtml: string) {
  const w = window.open('', '_blank', 'width=900,height=1000')
  if (!w) throw new Error('Allow pop-ups for this site to download the PDF.')
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    body{font:13px/1.45 system-ui,Segoe UI,Roboto,sans-serif;color:#1c1c1a;margin:32px}
    h1{font-size:20px;margin:0 0 4px} h2{font-size:15px;margin:24px 0 8px}
    table{width:100%;border-collapse:collapse;margin-top:8px} th,td{padding:6px 8px;border-bottom:1px solid #ddd;text-align:left}
    td.n,th.n{text-align:right;font-variant-numeric:tabular-nums} .muted{color:#666} .total td{font-weight:600;border-top:2px solid #333}
    .head{display:flex;justify-content:space-between;gap:24px;border-bottom:2px solid #c2410c;padding-bottom:12px}
    @media print{button{display:none}}
  </style></head><body>${bodyHtml}<p><button onclick="print()">Print / Save as PDF</button></p></body></html>`)
  w.document.close()
  w.focus()
  setTimeout(() => w.print(), 300)
}
