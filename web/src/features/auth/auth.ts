import { createContext, useContext } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, type TokenPair } from '@/lib/api';

export type Role = 'SUPER_ADMIN' | 'ADMIN' | 'SAVER';

/** GET /auth/me */
export interface Me {
  id: string;
  role: Role;
  status: string;
  fullName: string;
  username: string;
  email: string | null;
  phone: string;
  phoneVerifiedAt: string | null;
  lastLoginAt: string | null;
  mustChangePassword: boolean;
}

export interface LoginResult extends TokenPair {
  mustChangePassword: boolean;
}

export const ME_KEY = ['auth', 'me'] as const;

/** Where each role lands after signing in. */
export function homeFor(role: Role) {
  return role === 'SAVER' ? '/my' : '/admin';
}

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  SAVER: 'Saver',
};

export interface AuthContextValue {
  signedIn: boolean;
  login(identifier: string, password: string): Promise<Me>;
  logout(): Promise<void>;
  /** After a password change: the API ended every other session and sent a new pair. */
  replaceTokens(tokens: TokenPair): void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}

export async function fetchMe() {
  return (await api.get<Me>('/auth/me')).data;
}

/** The signed-in user. Only runs while there is a session. */
export function useMe() {
  const { signedIn } = useAuth();
  return useQuery({
    queryKey: ME_KEY,
    queryFn: fetchMe,
    enabled: signedIn,
    staleTime: 5 * 60_000,
    retry: false,
  });
}
