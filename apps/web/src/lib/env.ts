/** Empty string = same origin (the Vite dev server proxies /api, /uploads and /socket.io). */
export const API_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

/** Resolve server-relative asset paths (e.g. `/uploads/avatars/x.webp`) against the API origin. */
export const resolveAssetUrl = (path: string | null | undefined) =>
  path ? (path.startsWith("/") ? `${API_URL}${path}` : path) : undefined;
