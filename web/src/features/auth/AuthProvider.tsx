import { useQueryClient } from '@tanstack/react-query';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { authApi, session, type TokenPair } from '@/lib/api';
import { AuthContext, fetchMe, ME_KEY, type LoginResult } from './auth';

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [signedIn, setSignedIn] = useState(() => session.hasSession());

  // The API refused to renew the session (expired, or signed out elsewhere).
  useEffect(
    () =>
      session.onSignedOut(() => {
        setSignedIn(false);
        queryClient.clear();
      }),
    [queryClient],
  );

  const login = useCallback(
    async (identifier: string, password: string) => {
      const { data } = await authApi.post<LoginResult>('/auth/login', {
        identifier,
        password,
      });
      session.save(data);
      const me = await queryClient.fetchQuery({
        queryKey: ME_KEY,
        queryFn: fetchMe,
      });
      setSignedIn(true);
      return me;
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    const refreshToken = session.refreshToken;
    session.clear();
    setSignedIn(false);
    queryClient.clear();
    if (refreshToken) {
      // Ends the session on the server too; signing out here works either way.
      await authApi.post('/auth/logout', { refreshToken }).catch(() => {});
    }
  }, [queryClient]);

  const replaceTokens = useCallback(
    (tokens: TokenPair) => {
      session.save(tokens);
      void queryClient.invalidateQueries({ queryKey: ME_KEY });
    },
    [queryClient],
  );

  const value = useMemo(
    () => ({ signedIn, login, logout, replaceTokens }),
    [signedIn, login, logout, replaceTokens],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
