// utils/idGenerator.js

const pad = (n, len = 4) => String(n).padStart(len, '0');

export const generateVehicleId = (existingCars = []) => {
  const maxId = existingCars.reduce((max, car) => {
    const num = parseInt((car.vehicleId || '').replace('CAR-', ''), 10);
    return isNaN(num) ? max : Math.max(max, num);
  }, 0);
  return `CAR-${pad(maxId + 1)}`;
};

export const generateRepairNo = (existingRepairs = []) => {
  const maxId = existingRepairs.reduce((max, r) => {
    const num = parseInt((r.repairNo || '').replace('REP-', ''), 10);
    return isNaN(num) ? max : Math.max(max, num);
  }, 0);
  return `REP-${pad(maxId + 1)}`;
};

export const generateClaimNo = (existingClaims = []) => {
  const maxId = existingClaims.reduce((max, c) => {
    const num = parseInt((c.claimNo || '').replace('CLM-', ''), 10);
    return isNaN(num) ? max : Math.max(max, num);
  }, 0);
  return `CLM-${pad(maxId + 1)}`;
};

export const generateChallanNo = (existingRecords = []) => {
  const used = new Set(existingRecords.map(record => String(typeof record === 'string' ? record : record?.challanNo || '').trim().toUpperCase()));
  let next = 1;
  used.forEach(value => {
    // Older CH-123456 values came from the clock, not the new numbered series.
    const match = /^CH-(\d{4,5})$/.exec(value);
    if (match) next = Math.max(next, Number(match[1]) + 1);
  });
  while (used.has(`CH-${pad(next)}`)) next++;
  return `CH-${pad(next)}`;
};

export const generateEmiNo = (existingCars = []) => {
  const maxId = (existingCars || []).reduce((max, car) => {
    const raw = car?.emiNo || (typeof car === 'string' ? car : '');
    const num = parseInt(String(raw).replace(/[^0-9]/g, ''), 10);
    return isNaN(num) ? max : Math.max(max, num);
  }, 0);
  return `EMI-${pad(maxId + 1)}`;
};

export const generateInsuranceId = (existingInsurance = []) => {
  const maxId = (existingInsurance || []).reduce((max, ins) => {
    const raw = ins?.insuranceId || ins?.id || (typeof ins === 'string' ? ins : '');
    const num = parseInt(String(raw).replace(/[^0-9]/g, ''), 10);
    return isNaN(num) ? max : Math.max(max, num);
  }, 0);
  return `INS-${pad(maxId + 1)}`;
};

export const generateRenewalId = (existingInsurance = []) => {
  const maxId = (existingInsurance || []).reduce((max, ins) => {
    const raw = ins?.renewalId || ins?.reinsId || '';
    const num = parseInt(String(raw).replace(/[^0-9]/g, ''), 10);
    return isNaN(num) ? max : Math.max(max, num);
  }, 0);
  return `REINS-${pad(maxId + 1)}`;
};

export const generateId = () => `id_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
