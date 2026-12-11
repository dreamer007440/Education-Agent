import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from "react";
import type { DemoCaseKey } from "./demoFixtures";

type DemoModeContextValue = {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  caseKey: DemoCaseKey;
  setCaseKey: (caseKey: DemoCaseKey) => void;
};

const STORAGE_KEY = "a3-demo-mode-enabled";
const CASE_STORAGE_KEY = "a3-demo-mode-case";
const DemoModeContext = createContext<DemoModeContextValue | null>(null);

export function DemoModeProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabledState] = useState(false);
  const [caseKey, setCaseKeyState] = useState<DemoCaseKey>("beginner");

  useEffect(() => {
    const savedValue = window.localStorage.getItem(STORAGE_KEY);
    const savedCaseKey = window.localStorage.getItem(CASE_STORAGE_KEY);
    setEnabledState(savedValue === "true");
    if (savedCaseKey) {
        setCaseKeyState(savedCaseKey as DemoCaseKey);
    }
  }, []);

  const value = useMemo<DemoModeContextValue>(
    () => ({
      enabled,
      caseKey,
      setEnabled: (nextEnabled) => {
        setEnabledState(nextEnabled);
        window.localStorage.setItem(STORAGE_KEY, String(nextEnabled));
      },
      setCaseKey: (nextCaseKey) => {
        setCaseKeyState(nextCaseKey);
        window.localStorage.setItem(CASE_STORAGE_KEY, nextCaseKey);
      },
    }),
    [caseKey, enabled]
  );

  return <DemoModeContext.Provider value={value}>{children}</DemoModeContext.Provider>;
}

export function useDemoMode() {
  const context = useContext(DemoModeContext);
  if (!context) {
    throw new Error("useDemoMode must be used within DemoModeProvider");
  }
  return context;
}
