export function csv(rows: (string | number | boolean | undefined)[][]) {
  return (
    '\uFEFF' +
    rows
      .map(row =>
        row
          .map(cell => {
            const text = String(cell ?? '');
            const safe =
              typeof cell === 'string' && /^[\s\p{Cc}]*[=+@-]/u.test(text) ? "'" + text : text;
            return '"' + safe.replace(/"/g, '""') + '"';
          })
          .join(',')
      )
      .join('\r\n')
  );
}
export function download(name: string, rows: Parameters<typeof csv>[0], excel = false) {
  const url = URL.createObjectURL(
    new Blob([excel ? spreadsheet(rows) : csv(rows)], {
      type: excel ? 'application/xml' : 'text/csv;charset=utf-8',
    })
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = name + (excel ? '.xml' : '.csv');
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
// Excel XML Spreadsheet 2003. Text cells stay text, including formula-like identifiers.
export function spreadsheet(rows: Parameters<typeof csv>[0]) {
  const escape = (value: string) =>
    value
      .replace(/\p{Cc}/gu, c => (['\n', '\r', '\t'].includes(c) ? c : ''))
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  return (
    '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
    Array.from(
      { length: Math.ceil(Math.max(1, rows.length - 1) / 60000) },
      (_, i) =>
        '<Worksheet ss:Name="SPACE ' +
        (i + 1) +
        '"><Table>' +
        [rows[0], ...rows.slice(1 + i * 60000, 1 + (i + 1) * 60000)]
          .map(
            row =>
              '<Row>' +
              row
                .map(
                  cell =>
                    '<Cell><Data ss:Type="' +
                    (typeof cell === 'number' ? 'Number' : 'String') +
                    '">' +
                    escape(String(cell ?? '')) +
                    '</Data></Cell>'
                )
                .join('') +
              '</Row>'
          )
          .join('') +
        '</Table></Worksheet>'
    ).join('') +
    '</Workbook>'
  );
}
