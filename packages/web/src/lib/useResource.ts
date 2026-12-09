import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from './api';

export interface ResourceState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
  setData: (updater: T | ((current: T | null) => T | null)) => void;
}

export function useResource<T>(loader: () => Promise<T>, deps: unknown[] = [], enabled = true): ResourceState<T> {
  const [data, setDataState] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [nonce, setNonce] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    loaderRef
      .current()
      .then((result) => {
        if (active) setDataState(result);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof ApiError ? cause.message : 'Não foi possível carregar os dados.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce, enabled]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);
  const setData = useCallback((updater: T | ((current: T | null) => T | null)) => {
    setDataState((current) => (typeof updater === 'function' ? (updater as (c: T | null) => T | null)(current) : updater));
  }, []);

  return { data, error, loading, reload, setData };
}
