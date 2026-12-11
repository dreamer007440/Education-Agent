import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from "react";

import { api } from "./api";
import type { AuthCredentials, AuthRegisterPayload, UserAccount } from "./types";

type AuthContextValue = {
  initialized: boolean;
  token: string | null;
  user: UserAccount | null;
  login: (payload: AuthCredentials) => Promise<void>;
  register: (payload: AuthRegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
};

type StoredSession = {
  token: string;
  user: UserAccount;
};

const AUTH_STORAGE_KEY = "learning-auth-session";
const AuthContext = createContext<AuthContextValue | null>(null);

function readSession(): StoredSession | null {
  if (typeof window === "undefined") {
    return null;
  }
  const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as StoredSession;
  } catch {
    return null;
  }
}

function writeSession(session: StoredSession | null) {
  if (typeof window === "undefined") {
    return;
  }
  if (!session) {
    window.localStorage.removeItem(AUTH_STORAGE_KEY);
    return;
  }
  window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [initialized, setInitialized] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserAccount | null>(null);

  useEffect(() => {
    const session = readSession();
    if (!session) {
      api.setAuthToken(null);
      setInitialized(true);
      return;
    }

    api.setAuthToken(session.token);
    api
      .getCurrentUser()
      .then((currentUser) => {
        setToken(session.token);
        setUser(currentUser);
        writeSession({ token: session.token, user: currentUser });
      })
      .catch(() => {
        api.setAuthToken(null);
        writeSession(null);
      })
      .finally(() => setInitialized(true));
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      initialized,
      token,
      user,
      login: async (payload) => {
        const result = await api.login(payload);
        api.setAuthToken(result.token);
        setToken(result.token);
        setUser(result.user);
        writeSession(result);
      },
      register: async (payload) => {
        const result = await api.register(payload);
        api.setAuthToken(result.token);
        setToken(result.token);
        setUser(result.user);
        writeSession(result);
      },
      logout: async () => {
        try {
          await api.logout();
        } catch {
          // 忽略退出时的后端异常，前端仍然清理本地会话。
        } finally {
          api.setAuthToken(null);
          setToken(null);
          setUser(null);
          writeSession(null);
        }
      },
    }),
    [initialized, token, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth 必须在 AuthProvider 中使用");
  }
  return context;
}
