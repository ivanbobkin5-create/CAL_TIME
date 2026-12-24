// Holds ephemeral Bitrix24 session Bearer token in JS memory (avoids duplicating secrets in localStorage)
let inMemoryAuthToken: string | null = null;

export function setAuthTokenInMemory(token: string | null | undefined): void {
  const cleaned = token ? String(token).trim() : "";
  inMemoryAuthToken = cleaned || null;
}

export function getEffectiveAuthToken(explicitToken?: string | null): string {
  if (explicitToken && String(explicitToken).trim()) {
    return String(explicitToken).trim();
  }
  if (inMemoryAuthToken) {
    return inMemoryAuthToken;
  }
  try {
    return (
      localStorage.getItem("auth_token") ||
      localStorage.getItem("token") ||
      ""
    );
  } catch {
    return "";
  }
}
