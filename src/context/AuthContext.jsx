// context/AuthContext.jsx
import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  authenticateUser,
  fetchCurrentUserSession,
  logoutUserSession,
  addUserToSheet,
  updateUserInSheet,
  deleteUserFromSheet,
  pushUsersToSheet,
  syncUsersFromSheet,
} from '../store/dataStore';

const AUTH_STORAGE_KEY = 'cms_current_user';
const SESSION_TOKEN_KEY = 'cms_session_token';
const USERS_STORAGE_KEY = 'cms_users';

export const PAGE_KEYS = {
  DASHBOARD: 'dashboard',
  PURCHASE_CAR: 'purchase_car',
  VEHICLE_EMI: 'vehicle_emi',
  CHALLANS: 'challans',
  FASTAG: 'fastag',
  INSURANCE: 'insurance',
  CAR_REPAIR: 'car_repair',
  ACCIDENT_CLAIMS: 'accident_claims',
  VENDOR_OFFERS: 'vendor_offers',
  APPROVALS: 'approvals',
  DELIVERY: 'delivery',
  PAYMENT: 'payment',
  REPORT: 'report',
};

export const PAGE_CONFIG = [
  { key: PAGE_KEYS.DASHBOARD, label: 'Dashboard', path: '/', defaultLevel: 'full' },
  { key: PAGE_KEYS.PURCHASE_CAR, label: 'Purchase Car', path: '/purchase-car', defaultLevel: 'full' },
  { key: PAGE_KEYS.VEHICLE_EMI, label: 'Vehicle on EMI', path: '/vehicle-emi', defaultLevel: 'full' },
  { key: PAGE_KEYS.CHALLANS, label: 'Challan', path: '/challans', defaultLevel: 'full' },
  { key: PAGE_KEYS.FASTAG, label: 'Fastag', path: '/fastags', defaultLevel: 'full' },
  { key: PAGE_KEYS.INSURANCE, label: 'Insurance', path: '/insurance', defaultLevel: 'full' },
  { key: PAGE_KEYS.CAR_REPAIR, label: 'Car Repair', path: '/car-repair', defaultLevel: 'full' },
  { key: PAGE_KEYS.ACCIDENT_CLAIMS, label: 'Accident / Claims', path: '/accident-claims', defaultLevel: 'full' },
  { key: PAGE_KEYS.VENDOR_OFFERS, label: 'Vendor Offers', path: '/vendor-offers', defaultLevel: 'full' },
  { key: PAGE_KEYS.APPROVALS, label: 'Approvals', path: '/approvals', defaultLevel: 'full' },
  { key: PAGE_KEYS.DELIVERY, label: 'Delivery Of Car', path: '/delivery', defaultLevel: 'full' },
  { key: PAGE_KEYS.PAYMENT, label: 'Payment', path: '/payment', defaultLevel: 'full' },
  { key: PAGE_KEYS.REPORT, label: 'Car Report', path: '/report', defaultLevel: 'full' },
];

export const ACCESS_LEVELS = {
  NONE: 'none',
  VIEW: 'view',
  FULL: 'full',
};

// Always strip passwords before storing or rendering user objects on the client.
const sanitizeUser = (user) => {
  if (!user || typeof user !== 'object') return null;
  const { password: _removed, ...safe } = user;
  if (safe.hasPassword === undefined && _removed !== undefined) {
    safe.hasPassword = Boolean(_removed);
  }
  return safe;
};

const clearAuthStorage = () => {
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    localStorage.removeItem(SESSION_TOKEN_KEY);
    localStorage.removeItem(USERS_STORAGE_KEY);
  } catch {
    // ignore storage failures
  }
};

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [users, setUsers] = useState(() => {
    try {
      const stored = localStorage.getItem(USERS_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          const clean = parsed.map(sanitizeUser).filter(Boolean);
          // Immediately scrub any legacy plaintext passwords saved before this security fix
          if (JSON.stringify(parsed) !== JSON.stringify(clean)) {
            localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(clean));
          }
          return clean;
        }
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const stored = localStorage.getItem(AUTH_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && parsed.email) {
          const clean = sanitizeUser(parsed);
          if (parsed.password !== undefined) {
            localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(clean));
          }
          return clean;
        }
      }
    } catch {
      // ignore
    }
    return null;
  });

  const [loading, setLoading] = useState(false);

  const logout = useCallback(() => {
    const token = localStorage.getItem(SESSION_TOKEN_KEY);
    if (token) {
      logoutUserSession(token).catch(() => {});
    }
    setCurrentUser(null);
    setUsers([]);
    clearAuthStorage();
  }, []);

  // Re-validate session & refresh permissions from Apps Script on app load (no passwords ever fetched).
  useEffect(() => {
    const token = localStorage.getItem(SESSION_TOKEN_KEY);
    if (!token || !currentUser) return;
    let cancelled = false;
    fetchCurrentUserSession(token)
      .then((res) => {
        if (cancelled) return;
        if (res?.status === 'success' && res.user) {
          const safe = sanitizeUser(res.user);
          setCurrentUser(safe);
          localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(safe));
        } else if (res?.status === 'unauthorized') {
          logout();
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep client user list sanitized whenever updated by admin sync
  useEffect(() => {
    const handleSync = () => {
      try {
        const stored = localStorage.getItem(USERS_STORAGE_KEY);
        if (!stored) return;
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          const clean = parsed.map(sanitizeUser).filter(Boolean);
          setUsers(clean);

          const activeRaw = localStorage.getItem(AUTH_STORAGE_KEY);
          if (activeRaw) {
            const active = JSON.parse(activeRaw);
            const found = clean.find(u => u.email.toLowerCase() === active.email.toLowerCase());
            if (found) {
              setCurrentUser(found);
              localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(found));
            }
          }
        }
      } catch (err) {
        console.warn('User sync listener error:', err);
      }
    };

    window.addEventListener('cms_users_updated', handleSync);
    return () => window.removeEventListener('cms_users_updated', handleSync);
  }, []);

  const saveUsers = (updatedUsers) => {
    const clean = updatedUsers.map(sanitizeUser).filter(Boolean);
    setUsers(clean);
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(clean));

    if (currentUser) {
      const active = clean.find(u => u.id === currentUser.id || u.email.toLowerCase() === currentUser.email.toLowerCase());
      if (active) {
        setCurrentUser(active);
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(active));
      }
    }
  };

  const login = async (email, password) => {
    setLoading(true);
    try {
      const cleanEmail = (email || '').trim().toLowerCase();
      if (!cleanEmail || !password) {
        throw new Error('Please enter both email and password.');
      }
      const res = await authenticateUser(cleanEmail, password);
      if (res?.status === 'success' && res.user && res.token) {
        const safeUser = sanitizeUser(res.user);
        localStorage.setItem(SESSION_TOKEN_KEY, res.token);
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(safeUser));
        setCurrentUser(safeUser);
        return safeUser;
      }
      throw new Error(res?.message || 'Unable to verify credentials. Please check the deployed Apps Script.');
    } finally {
      setLoading(false);
    }
  };

  const hasPageAccess = (pageKey) => {
    if (!currentUser) return false;
    if (currentUser.role === 'admin') return true;
    const perm = currentUser.permissions?.[pageKey];
    if (perm === undefined) return true;
    return perm === ACCESS_LEVELS.VIEW || perm === ACCESS_LEVELS.FULL;
  };

  const canEditPage = (pageKey) => {
    if (!currentUser) return false;
    if (currentUser.role === 'admin') return true;
    const perm = currentUser.permissions?.[pageKey];
    if (perm === undefined) return true;
    return perm === ACCESS_LEVELS.FULL;
  };

  const getPageAccessLevel = (pageKey) => {
    if (!currentUser) return ACCESS_LEVELS.NONE;
    if (currentUser.role === 'admin') return ACCESS_LEVELS.FULL;
    return currentUser.permissions?.[pageKey] || ACCESS_LEVELS.FULL;
  };

  const addUser = async (userData) => {
    const res = await addUserToSheet(userData);
    if (res?.status !== 'success') {
      if (res?.status === 'unauthorized') logout();
      throw new Error(res?.message || 'Could not create user on server.');
    }
    const created = sanitizeUser(res.user) || sanitizeUser({
      ...userData,
      id: `user_${Date.now()}`,
      hasPassword: Boolean(userData.password),
      createdAt: new Date().toISOString(),
      permissions: userData.permissions || PAGE_CONFIG.reduce((acc, p) => ({ ...acc, [p.key]: ACCESS_LEVELS.VIEW }), {}),
    });
    saveUsers([...users, created]);
    return created;
  };

  const updateUser = async (userId, updatedData) => {
    const target = users.find(u => u.id === userId);
    if (!target) throw new Error('User not found.');
    const res = await updateUserInSheet({ ...target, ...updatedData, email: updatedData.email || target.email });
    if (res?.status !== 'success') {
      if (res?.status === 'unauthorized') logout();
      throw new Error(res?.message || 'Could not update user on server.');
    }
    const safeUpdated = sanitizeUser(res.user) || sanitizeUser({
      ...target,
      ...updatedData,
      hasPassword: Boolean(updatedData.password) || target.hasPassword,
      updatedAt: new Date().toISOString(),
    });
    saveUsers(users.map(u => (u.id === userId ? safeUpdated : u)));
    return safeUpdated;
  };

  const deleteUser = async (userId) => {
    if (userId === currentUser?.id) {
      throw new Error('You cannot delete your own logged-in account.');
    }
    const target = users.find(u => u.id === userId);
    if (!target) throw new Error('User not found.');
    const res = await deleteUserFromSheet(target.email);
    if (res?.status !== 'success') {
      if (res?.status === 'unauthorized') logout();
      throw new Error(res?.message || 'Could not delete user on server.');
    }
    saveUsers(users.filter(u => u.id !== userId));
  };

  const syncWithSheetNow = async () => {
    try {
      return await syncUsersFromSheet();
    } catch (err) {
      if (/session expired|unauthorized/i.test(err?.message || '')) logout();
      throw err;
    }
  };

  const pushUsersToSheetNow = async () => {
    return await pushUsersToSheet(users);
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        isAdmin: currentUser?.role === 'admin',
        users,
        loading,
        login,
        logout,
        hasPageAccess,
        canEditPage,
        getPageAccessLevel,
        addUser,
        updateUser,
        deleteUser,
        syncWithSheetNow,
        pushUsersToSheetNow,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
