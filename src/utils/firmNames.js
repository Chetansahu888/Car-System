const normalize = (value) => String(value ?? '').trim().toLowerCase();
const registrationKey = (value) => normalize(value).replace(/[^a-z0-9]/g, '');

// Resolve workflow records through their vehicle or repair reference. Car names
// are only a fallback when they identify exactly one vehicle in the fleet.
export const createFirmNameResolver = (cars = [], repairs = []) => {
  const byId = new Map();
  const byRegistration = new Map();
  const byName = new Map();
  const byRepair = new Map();

  for (const car of cars) {
    if (car.vehicleId) byId.set(normalize(car.vehicleId), car);
    if (car.registrationNo) byRegistration.set(registrationKey(car.registrationNo), car);
    const name = normalize(car.carName);
    if (name) byName.set(name, byName.has(name) ? null : car);
  }
  for (const repair of repairs) {
    if (repair.repairNo) byRepair.set(normalize(repair.repairNo), repair);
  }

  return (record = {}) => {
    const repair = byRepair.get(normalize(record.repairNo));
    const vehicleId = record.vehicleId || repair?.vehicleId;
    const registrationNo = record.registrationNo || repair?.registrationNo;
    const name = record.carName || record.vehicleName || repair?.carName;
    const car = byId.get(normalize(vehicleId))
      || byRegistration.get(registrationKey(registrationNo))
      || (!vehicleId && !registrationNo ? byName.get(normalize(name)) : null);
    return car?.firmName?.trim() || record.firmName?.trim() || repair?.firmName?.trim() || '—';
  };
};
