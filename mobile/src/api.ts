export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');

export type Stop = {
  id: string;
  title: string;
  description: string;
  time: string;
  lat: number | null;
  lng: number | null;
  imageUrl: string;
};

export type Tour = {
  id: string;
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  meetingPoint: string;
  code: string;
  stops: Stop[];
  live: { active: boolean; startedAt: string | null };
  guideName: string;
  participantCount: number;
  createdAt: string;
};

export type Participant = { id: string; tourId: string; name: string; joinedAt: string };

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type Options = { method?: string; body?: unknown; token?: string | null };

export async function api<T>(path: string, { method, body, token }: Options = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: method ?? (body !== undefined ? 'POST' : 'GET'),
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || 'Bir hata oluştu', res.status);
  return data as T;
}
