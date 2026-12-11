import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from "react";

type ActiveProfileContextValue = {
  activeProfileId: number | null;
  setActiveProfileId: (profileId: number | null) => void;
};

const STORAGE_KEY = "a3-active-profile-id";
const ActiveProfileContext = createContext<ActiveProfileContextValue | null>(null);

export function ActiveProfileProvider({ children }: { children: ReactNode }) {
  const [activeProfileId, setActiveProfileIdState] = useState<number | null>(null);

  useEffect(() => {
    const savedValue = window.localStorage.getItem(STORAGE_KEY);
    if (!savedValue) {
      return;
    }
    const parsed = Number(savedValue);
    if (!Number.isNaN(parsed)) {
      setActiveProfileIdState(parsed);
    }
  }, []);

  const value = useMemo<ActiveProfileContextValue>(
    () => ({
      activeProfileId,
      setActiveProfileId: (profileId) => {
        setActiveProfileIdState(profileId);
        if (profileId == null) {
          window.localStorage.removeItem(STORAGE_KEY);
        } else {
          window.localStorage.setItem(STORAGE_KEY, String(profileId));
        }
      },
    }),
    [activeProfileId]
  );

  return <ActiveProfileContext.Provider value={value}>{children}</ActiveProfileContext.Provider>;
}

export function useActiveProfile() {
  const context = useContext(ActiveProfileContext);
  if (!context) {
    throw new Error("useActiveProfile must be used within ActiveProfileProvider");
  }
  return context;
}
