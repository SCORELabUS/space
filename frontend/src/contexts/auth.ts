import { createContext } from 'react';
import type { AuthConfig } from '@/api/auth/identityApi';

export interface UserData {
  username: string;
  apiKey: string;
  role: string;
  displayName?: string;
  identityAlias?: string;
}

export interface AuthContextType {
  isAuthenticated: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  config: AuthConfig;
  acceptSession: (user: UserData) => void;
  user: UserData;
  updateUser: (newUser: Partial<UserData>) => void;
  refreshOrganizations: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);
