import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type SessionUser } from './api';
import { Login } from './Login';
import { Shell } from './Shell';

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; user: SessionUser | null };

export function App() {
  const [state, setState] = useState<State>({ status: 'loading' });

  const load = useCallback(() => {
    api<SessionUser>('/auth/me').then(
      (user) => setState({ status: 'ready', user }),
      (error: ApiError) =>
        setState(
          error.status === 401
            ? { status: 'ready', user: null }
            : { status: 'error', message: error.message },
        ),
    );
  }, []);

  useEffect(load, [load]);

  if (state.status === 'loading') return <p className="center">Memuat…</p>;
  if (state.status === 'error') {
    return (
      <div className="center">
        <p role="alert">{state.message}</p>
        <button className="btn" onClick={load}>
          Coba lagi
        </button>
      </div>
    );
  }
  const setUser = (user: SessionUser | null) => setState({ status: 'ready', user });
  return state.user ? (
    <Shell user={state.user} onSignedOut={() => setUser(null)} onChanged={load} />
  ) : (
    <Login onSignedIn={setUser} />
  );
}
