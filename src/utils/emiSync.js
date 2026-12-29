const normalize = (value) => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

const read = (row, ...names) => {
  for (const name of names) {
    const key = Object.keys(row).find(k => normalize(k) === normalize(name));
    const value = key === undefined ? undefined : row[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') return value;
  }
  return undefined;
};

// Apps Script serializes sheet dates as M/d/yyyy, unlike Indian display dates.
const sheetDate = (value) => {
  if (typeof value !== 'string') return value;
  const match = value.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s|$)/);
  return match ? `${match[3]}-${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}` : value;
};

// "M/D/YYYY HH:mm:ss" (sheet / app timestamp) → epoch ms, or null
const sheetTime = (value) => {
  const m = String(value ?? '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  return new Date(+m[3], +m[1] - 1, +m[2], +m[4], +m[5], +(m[6] || 0)).getTime();
};
const LINK_WINDOW_MS = 5 * 60 * 1000;

const fields = {
  emiNo: ['EMI No'],
  hypothecationBank: ['HYPOTHICATION BANK', 'Hypothecation Bank', 'Bank Name'],
  loanAmount: ['Total Loan Amount (₹)', 'Loan Amount'],
  emiAmount: ['Monthly EMI Amount (₹)', 'Monthly EMI (₹)', 'EMI Amount'],
  emiStartDate: ['EMI Start Date'],
  lastEmiDate: ['Last EMI Date'],
  dateOfReleaseHypothecation: ['DATE OF RELEASE OF HYPOTHICATION'],
  totalEmis: ['Total Tenure (Months / Total EMIs)', 'Total EMIs'],
  paidEmis: ['EMIs Paid So Far (Count)', 'Paid EMIs'],
  paidEmiAmount: ['Amount Paid So Far (₹) (अब तक पे किया)', 'Paid EMI Amount'],
  remainingLoanAmount: ['Remaining Balance to Pay (₹) (बाकी है)', 'Remaining Loan Amount'],
  // "Planned" (sheet formula) of the next unpaid installment row
  emiPlannedDate: ['Planned'],
  // installment numbers (EMI-0001-0003 ...) whose "Emi Paid" is filled in the sheet
  emiPaidInstallments: ['Paid Installments'],
};

// Loan number of an EMI No: "EMI-0001-0003" -> "EMI-0001".
export const emiLoanNo = (value) => {
  const m = String(value ?? '').trim().toUpperCase().match(/^(EMI-\d+)/);
  return m ? m[1] : String(value ?? '').trim();
};

// The sheet keeps one row per installment (EMI-0001-0001 ... EMI-0001-0048).
// Collapse them into one row per loan: loan details from the rows, paid count from "Emi Paid",
// and "Next EMI Date" / "Planned" of the first unpaid installment.
export const groupInstallmentRows = (rows) => {
  const groups = new Map();
  const loose = [];
  rows.forEach(row => {
    const no = read(row, 'EMI No');
    // only installment rows (EMI-0001-0001) are grouped; old one-row loans stay as they are
    if (!no || !/^EMI-\d+-\d+$/i.test(String(no).trim())) { loose.push(row); return; }
    const loan = emiLoanNo(no);
    if (!groups.has(loan)) groups.set(loan, []);
    groups.get(loan).push(row);
  });
  const installmentOf = row => Number(String(read(row, 'EMI No') || '').split('-')[2]) || 0;
  const loans = [...groups.entries()].map(([loan, list]) => {
    const sorted = [...list].sort((a, b) => installmentOf(a) - installmentOf(b));
    const paid = sorted.filter(r => read(r, 'Emi Paid') !== undefined);
    const nextUnpaid = sorted.find(r => read(r, 'Emi Paid') === undefined);
    const base = { ...sorted[0] };
    const withVehicle = sorted.find(r => read(r, 'Vehicle ID') !== undefined);
    const countKey = Object.keys(base).find(k => normalize(k) === normalize('EMIs Paid So Far (Count)')) || 'EMIs Paid So Far (Count)';
    const plannedKey = Object.keys(base).find(k => normalize(k) === 'planned') || 'Planned';
    const vehicleKey = Object.keys(base).find(k => normalize(k) === 'vehicleid') || 'Vehicle ID';
    return {
      ...base,
      'EMI No': loan,
      [vehicleKey]: withVehicle ? read(withVehicle, 'Vehicle ID') : (base[vehicleKey] ?? ''),
      [countKey]: paid.length > (Number(read(base, 'EMIs Paid So Far (Count)')) || 0) ? paid.length : (base[countKey] ?? ''),
      [plannedKey]: nextUnpaid ? (read(nextUnpaid, 'Planned') ?? '') : '',
      'Next EMI Date': nextUnpaid ? (read(nextUnpaid, 'Next EMI Date') ?? '') : '',
      'Paid Installments': paid.map(r => String(read(r, 'EMI No')).trim().toUpperCase()).filter(n => /^EMI-\d+-\d+$/.test(n)),
    };
  });
  return [...loans, ...loose];
};

export const mergeEmiRows = (cars, rawRows, previousCars = []) => {
  const rows = groupInstallmentRows(rawRows);
  const references = rows.map(row => ({
    vehicleId: normalize(read(row, 'Vehicle ID')),
    registration: normalize(read(row, 'Registration No.', 'REGISTRATION NO', 'Reg. No.')),
    emiNo: normalize(read(row, 'EMI No')),
  }));
  const matches = new Map();
  const used = new Set();
  cars.forEach((car, index) => {
    const previous = previousCars.find(c => c.vehicleId === car.vehicleId);
    const vid = normalize(car.vehicleId);
    const reg = normalize(car.registrationNo);
    const emi = normalize(car.emiNo || previous?.emiNo);
    const candidates = references.map((ref, i) => ({ ref, i })).filter(({ ref, i }) => {
      if (used.has(i)) return false;
      // An explicit vehicle reference always wins over an EMI number or suffix.
      if (ref.vehicleId) return !!vid && ref.vehicleId === vid;
      if (ref.registration) return !!reg && ref.registration === reg;
      return !!emi && !!ref.emiNo && ref.emiNo === emi;
    });
    if (candidates.length === 1) {
      matches.set(index, candidates[0].i);
      used.add(candidates[0].i);
    }
  });

  // Old rows have no vehicle reference. The Purchase Car form writes the car and its EMI row in the
  // same save, a few seconds apart, so link a row to the one EMI vehicle saved just before it.
  const rowTimes = rows.map(row => sheetTime(read(row, 'Timestamps', 'Timestamp')));
  const isEmiCar = car => car.hasEmi === true || String(car.hasEmi).toLowerCase() === 'yes' || String(car.emiStatus).toLowerCase() === 'yes';
  const near = (rowTime, car) => {
    const carTime = sheetTime(car.createdAt || car.timestamp);
    return rowTime !== null && carTime !== null && rowTime >= carTime - 60000 && rowTime - carTime <= LINK_WINDOW_MS;
  };
  references.forEach((ref, i) => {
    if (used.has(i) || ref.vehicleId || ref.registration || rowTimes[i] === null) return;
    const carHits = cars.map((car, ci) => ({ car, ci })).filter(({ car, ci }) => !matches.has(ci) && isEmiCar(car) && near(rowTimes[i], car));
    if (carHits.length !== 1) return;
    // the car must not be equally close to another unlinked row
    const rowHits = references.filter((r, j) => !used.has(j) && !r.vehicleId && !r.registration && near(rowTimes[j], carHits[0].car));
    if (rowHits.length !== 1) return;
    matches.set(carHits[0].ci, i);
    used.add(i);
  });

  // Old sheets have no vehicle reference. Recover only an unambiguous 1:1 link.
  const orphanRows = references.map((ref, i) => ({ ref, i }))
    .filter(({ ref, i }) => !used.has(i) && !ref.vehicleId && !ref.registration && ref.emiNo);
  const orphanCars = cars.map((car, i) => ({ car, i }))
    .filter(({ car, i }) => !matches.has(i) && (
      car.hasEmi === true || String(car.hasEmi).toLowerCase() === 'yes' || String(car.emiStatus).toLowerCase() === 'yes'
    ));
  if (orphanRows.length === 1 && orphanCars.length === 1) {
    const { car, i } = orphanCars[0];
    const previous = previousCars.find(c => c.vehicleId === car.vehicleId);
    const knownEmi = normalize(car.emiNo || previous?.emiNo);
    if (!knownEmi || knownEmi === orphanRows[0].ref.emiNo) {
      matches.set(i, orphanRows[0].i);
    }
  }

  return cars.map((car, index) => {
    if (!matches.has(index)) return car;
    const row = rows[matches.get(index)];
    const merged = { ...car, hasEmi: true, emiStatus: 'Yes' };
    for (const [field, aliases] of Object.entries(fields)) {
      const value = read(row, ...aliases, field);
      if (value !== undefined) {
        merged[field] = /Date$|dateOfReleaseHypothecation/.test(field) ? sheetDate(value) : value;
      }
    }
    return merged;
  });
};
