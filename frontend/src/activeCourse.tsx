import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from "react";

type ActiveCourseContextValue = {
  activeCourseId: number | null;
  activeCourseName: string | null;
  setActiveCourse: (course: { id: number | null; name?: string | null }) => void;
};

const STORAGE_ID_KEY = "a3-active-course-id";
const STORAGE_NAME_KEY = "a3-active-course-name";
const ActiveCourseContext = createContext<ActiveCourseContextValue | null>(null);

export function ActiveCourseProvider({ children }: { children: ReactNode }) {
  const [activeCourseId, setActiveCourseId] = useState<number | null>(null);
  const [activeCourseName, setActiveCourseName] = useState<string | null>(null);

  useEffect(() => {
    const savedId = window.localStorage.getItem(STORAGE_ID_KEY);
    const savedName = window.localStorage.getItem(STORAGE_NAME_KEY);
    if (savedId) {
      const parsed = Number(savedId);
      if (!Number.isNaN(parsed)) {
        setActiveCourseId(parsed);
      }
    }
    if (savedName) {
      setActiveCourseName(savedName);
    }
  }, []);

  const value = useMemo<ActiveCourseContextValue>(
    () => ({
      activeCourseId,
      activeCourseName,
      setActiveCourse: ({ id, name }) => {
        setActiveCourseId(id);
        setActiveCourseName(name ?? null);
        if (id == null) {
          window.localStorage.removeItem(STORAGE_ID_KEY);
        } else {
          window.localStorage.setItem(STORAGE_ID_KEY, String(id));
        }
        if (!name) {
          window.localStorage.removeItem(STORAGE_NAME_KEY);
        } else {
          window.localStorage.setItem(STORAGE_NAME_KEY, name);
        }
      },
    }),
    [activeCourseId, activeCourseName]
  );

  return <ActiveCourseContext.Provider value={value}>{children}</ActiveCourseContext.Provider>;
}

export function useActiveCourse() {
  const context = useContext(ActiveCourseContext);
  if (!context) {
    throw new Error("useActiveCourse must be used within ActiveCourseProvider");
  }
  return context;
}
