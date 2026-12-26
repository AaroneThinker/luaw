import axios, { AxiosError, type AxiosInstance } from 'axios';

/** What /auth/login, /auth/refresh and a password change return. */
export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export const API_BASE = '/api/v1';

/**
 * The access token lives only in memory (it lasts 15 minutes). The refresh
 * token is kept in sessionStorage: it survives a page reload but not closing
 * the tab, which suits a shared office computer. Each refresh token works
 * once; the API signs everyone out if an old one is reused.
 */
const REFRESH_KEY = 'luaw.refreshToken';
let accessToken: string | null = null;
const signedOutListeners = new Set<() => void>();

export const session = {
  get accessToken() {
    return accessToken;
  },
  get refreshToken() {
    return sessionStorage.getItem(REFRESH_KEY);
  },
  hasSession() {
    return accessToken !== null || sessionStorage.getItem(REFRESH_KEY) !== null;
  },
  save(tokens: TokenPair) {
    accessToken = tokens.accessToken;
    sessionStorage.setItem(REFRESH_KEY, tokens.refreshToken);
  },
  clear() {
    accessToken = null;
    sessionStorage.removeItem(REFRESH_KEY);
  },
  /** Called when the session ends on its own (refresh refused). Returns an unsubscribe. */
  onSignedOut(listener: () => void) {
    signedOutListeners.add(listener);
    return () => {
      signedOutListeners.delete(listener);
    };
  },
};

/** Calls that need the signed-in user. */
export const api: AxiosInstance = axios.create({
  baseURL: API_BASE,
  timeout: 20_000,
});
/** Sign-in calls (login, refresh, logout): never retried with a token. */
export const authApi: AxiosInstance = axios.create({
  baseURL: API_BASE,
  timeout: 20_000,
});

let refreshing: Promise<string | null> | null = null;

api.interceptors.request.use(async (config) => {
  // After a reload or in a new tab only the refresh token is left: get an
  // access token first, instead of a call that is sure to come back 401.
  if (!accessToken && sessionStorage.getItem(REFRESH_KEY)) {
    await refreshAccessToken();
  }
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

/**
 * Swaps the refresh token for a new pair. Calls made at the same time share
 * one refresh: sending the same refresh token twice would sign the user out.
 * Resolves to the new access token, or null when the session is over.
 */
export function refreshAccessToken(): Promise<string | null> {
  refreshing ??= (async () => {
    const refreshToken = session.refreshToken;
    if (!refreshToken) return null;
    try {
      const { data } = await authApi.post<TokenPair>('/auth/refresh', {
        refreshToken,
      });
      session.save(data);
      return data.accessToken;
    } catch (err) {
      // Refused: the session is over. A network failure keeps the token,
      // so the next call can try again.
      if (err instanceof AxiosError && err.response) {
        session.clear();
        signedOutListeners.forEach((listener) => listener());
      }
      return null;
    }
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

api.interceptors.response.use(undefined, async (error: unknown) => {
  if (!(error instanceof AxiosError) || error.response?.status !== 401) {
    throw error;
  }
  const config = error.config as
    (typeof error.config & { _retried?: boolean }) | undefined;
  if (!config || config._retried) throw error;
  config._retried = true;
  const token = await refreshAccessToken();
  if (!token) throw error;
  config.headers.Authorization = `Bearer ${token}`;
  return api.request(config);
});

/**
 * The message to show for a failed call. The API answers
 * `{ statusCode, message, error }`, where message is a sentence or, for a
 * form that failed validation, a list of them.
 */
export function errorMessage(
  error: unknown,
  fallback = 'Something went wrong. Try again.',
): string {
  if (error instanceof AxiosError) {
    if (!error.response) {
      return "Can't reach the server. Check the connection and try again.";
    }
    const message = (error.response.data as { message?: unknown } | undefined)
      ?.message;
    if (typeof message === 'string' && message) return message;
    if (Array.isArray(message) && message.length) return message.join('. ');
    if (error.response.status === 429) {
      return 'Too many tries. Wait a minute and try again.';
    }
  }
  return fallback;
}
