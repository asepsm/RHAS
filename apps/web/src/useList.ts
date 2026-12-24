import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

export function useList<T>(path: string) {
  const [items, setItems] = useState<T[]>();
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    setError('');
    try {
      setItems(await api<T[]>(path));
    } catch (failure) {
      setError((failure as Error).message);
    }
  }, [path]);

  useEffect(() => void reload(), [reload]);
  return { items, error, reload };
}
