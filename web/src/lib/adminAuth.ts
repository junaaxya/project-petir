const STORAGE_KEY = "petir.admin.key";
const SESSION_FLAG = "petir.admin.session";

export function getAdminKey(): string | null {
  if (typeof window === "undefined") return null;
  return window.sessionStorage.getItem(STORAGE_KEY);
}

export function hasAdminSession(): boolean {
  if (typeof window === "undefined") return false;
  return window.sessionStorage.getItem(SESSION_FLAG) === "1";
}

export function startAdminSession(key: string | null): void {
  if (key) window.sessionStorage.setItem(STORAGE_KEY, key);
  else window.sessionStorage.removeItem(STORAGE_KEY);
  window.sessionStorage.setItem(SESSION_FLAG, "1");
}

export function endAdminSession(): void {
  window.sessionStorage.removeItem(STORAGE_KEY);
  window.sessionStorage.removeItem(SESSION_FLAG);
}
