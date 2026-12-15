export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const NETWORK_ERROR = 'We could not reach the server. Check your connection and try again.';

/** Picks a readable message out of the different error shapes we receive. */
const messageOf = (body: unknown, status: number): string => {
  if (body && typeof body === 'object') {
    const { message, error } = body as { message?: unknown; error?: unknown };
    if (Array.isArray(message)) return message.join('. ');
    if (typeof message === 'string') return message;
    if (error && typeof error === 'object') {
      const { messages, reason } = error as { messages?: Record<string, unknown>; reason?: unknown };
      if (messages && typeof messages === 'object') {
        const details = Object.entries(messages).map(([field, reasons]) => `${field}: ${String(reasons)}`);
        if (details.length) return details.join('. ');
      }
      if (typeof reason === 'string') return reason;
    }
  }
  return `Request failed (${status})`;
};

export const requestJson = async <T>(url: string, init: RequestInit = {}): Promise<T> => {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...init.headers },
    });
  } catch {
    throw new ApiError(NETWORK_ERROR, 0);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = body && typeof body === 'object' ? (body as { code?: string }).code : undefined;
    throw new ApiError(messageOf(body, response.status), response.status, code);
  }
  return body as T;
};
