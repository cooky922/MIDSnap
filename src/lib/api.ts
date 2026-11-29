export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T = unknown>(
  method: string,
  url: string,
  body?: unknown
): Promise<T> {
  const headers: Record<string, string> = { 'X-MIDSnap': '1' };
  const init: RequestInit = { method, headers, credentials: 'same-origin' };

  if (body instanceof FormData) {
    init.body = body;
  } else if (body !== undefined) {
    init.body = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, init);
  if (res.status === 204) return null as T;

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const text = await res.text();
  const trimmed = text.trimStart();
  const looksLikeHtml = contentType.includes('text/html') || trimmed.startsWith('<');

  let parsed: unknown = null;
  if (text && !looksLikeHtml) {
    try {
      parsed = JSON.parse(text);
    } catch {
      // handled below
    }
  }

  if (!res.ok) {
    const errMsg =
      parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : '';
    throw new ApiError(res.status, errMsg || `Request failed (${res.status})`);
  }

  if (looksLikeHtml) {
    throw new ApiError(
      502,
      res.redirected
        ? 'The preview proxy redirected this API request. Reload the page and sign in again.'
        : 'API returned HTML instead of JSON. Ensure the backend server (server.js) is running.'
    );
  }

  if (!text) return null as T;
  if (parsed === null) {
    throw new ApiError(502, 'Unexpected non-JSON response from server.');
  }
  return parsed as T;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTimeAgo(ts: number): string {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return m <= 1 ? '1 min ago' : `${m} mins ago`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? '1 hr ago' : `${h} hrs ago`;
  const d = Math.round(h / 24);
  if (d <= 7) return d === 1 ? '1 day ago' : `${d} days ago`;
  return new Date(ts).toLocaleDateString();
}
