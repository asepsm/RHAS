import { useState, type FormEvent } from 'react';

/** Menangani status kirim dan pesan hasil untuk satu formulir. */
export function useForm(action: (values: Record<string, string>) => Promise<string | void>) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string }>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true);
    setResult(undefined);
    try {
      const text = await action(values);
      if (text) setResult({ ok: true, text });
    } catch (failure) {
      setResult({ ok: false, text: (failure as Error).message });
    }
    setBusy(false);
  }

  const message = result && (
    <p className={result.ok ? 'ok' : 'error'} role="status">
      {result.text}
    </p>
  );
  return { busy, submit, message };
}
