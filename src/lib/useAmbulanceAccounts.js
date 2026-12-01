import { useCallback, useEffect, useState } from 'react';
import {
  isAdminApiConfigured,
  listAmbulanceAccounts,
  AdminApiError,
} from './ambulanceAdminApi.js';

/**
 * Daftar akun ambulans dari layanan server (bukan dari Firebase client).
 * Hanya dimuat untuk operator. Mengembalikan data tanpa kata sandi.
 */
export function useAmbulanceAccounts({ enabled }) {
  const [accounts, setAccounts] = useState([]);
  const [status, setStatus] = useState('idle'); // idle | loading | ready | error | unconfigured
  const [error, setError] = useState(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    if (!isAdminApiConfigured()) {
      Promise.resolve().then(() => !cancelled && setStatus('unconfigured'));
      return () => {
        cancelled = true;
      };
    }
    Promise.resolve().then(() => !cancelled && setStatus('loading'));
    listAmbulanceAccounts()
      .then((list) => {
        if (cancelled) return;
        setAccounts(list);
        setError(null);
        setStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof AdminApiError ? err : new AdminApiError('unknown'));
        setStatus('error');
      });
    return () => {
      cancelled = true;
      setAccounts([]);
      setStatus('idle');
    };
  }, [enabled, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const upsert = useCallback((account) => {
    if (!account) return;
    setAccounts((prev) => [...prev.filter((a) => a.slot !== account.slot), account]);
  }, []);

  return { accounts, status: enabled ? status : 'idle', error, reload, upsert };
}
