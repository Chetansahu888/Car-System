const sheetKey = name => String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const referenceFields = new Set(['challanno', 'challannumber', 'paymentno', 'uniquenumber', 'uniqueno', 'sourceno', 'sheetoriginalno']);
const challanSheets = new Set(['challan', 'challans', 'challandetails']);

export const needsChallanNumberRepair = remote => Object.entries(remote || {}).some(([name, rows]) => {
  if (!Array.isArray(rows) || (!challanSheets.has(sheetKey(name)) && !['payment', 'payments'].includes(sheetKey(name)))) return false;
  return rows.some(row => Object.entries(row).some(([field, value]) => referenceFields.has(sheetKey(field)) && /^CH-\d{6}$/i.test(String(value || '').trim())));
});

// Apply only a server-acknowledged mapping. Internal IDs and financial data stay intact.
export const applyChallanNumberAliases = (record, aliases) => Object.fromEntries(Object.entries(record).map(([field, value]) => {
  if (referenceFields.has(sheetKey(field))) return [field, aliases[String(value || '').trim().toUpperCase()] || value];
  if (field === 'sourceDetails' && value && typeof value === 'object' && !Array.isArray(value)) return [field, applyChallanNumberAliases(value, aliases)];
  return [field, value];
}));

export const applyRemoteChallanAliases = (remote, aliases) => Object.fromEntries(Object.entries(remote).map(([name, rows]) => [
  name,
  Array.isArray(rows) && (challanSheets.has(sheetKey(name)) || ['payment', 'payments'].includes(sheetKey(name)))
    ? rows.map(row => applyChallanNumberAliases(row, aliases)) : rows,
]));
