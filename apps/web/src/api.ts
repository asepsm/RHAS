export type Role = 'SUPERADMIN' | 'HR_ADMIN' | 'EMPLOYEE';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  companyName: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Tidak bisa terhubung ke server. Periksa koneksi internet.', 0);
  }
  const json = (await res.json().catch(() => null)) as { data?: T; message?: string } | null;
  if (!res.ok || !json) {
    throw new ApiError(json?.message ?? 'Server bermasalah. Coba lagi.', res.status);
  }
  return json.data as T;
}
