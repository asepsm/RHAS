import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

export function useData<T>(path: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const latest = useRef('');

  const reload = useCallback(async () => {
    latest.current = path;
    setError('');
    try {
      const result = await api<T>(path);
      // Jawaban untuk filter lama diabaikan
      if (latest.current === path) setData(result);
    } catch (failure) {
      if (latest.current === path) setError((failure as Error).message);
    }
  }, [path]);

  useEffect(() => {
    setData(undefined);
    void reload();
  }, [reload]);
  return { data, error, reload };
}
