import { useEffect, useMemo, useState } from 'react';
import { getCars, getRepairs, onStoreUpdate } from '../store/dataStore';
import { createFirmNameResolver } from '../utils/firmNames';

export const useFirmName = () => {
  const [data, setData] = useState({ cars: [], repairs: [] });

  useEffect(() => {
    let active = true;
    let revision = 0;
    const load = async () => {
      const currentRevision = ++revision;
      const [cars, repairs] = await Promise.all([getCars(), getRepairs()]);
      if (active && currentRevision === revision) setData({ cars, repairs });
    };
    const unsubscribe = onStoreUpdate(load);
    load();
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return useMemo(() => createFirmNameResolver(data.cars, data.repairs), [data]);
};
