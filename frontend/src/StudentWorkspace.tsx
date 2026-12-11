import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import { NavLink, Navigate, Route, Routes, useNavigate } from "react-router-dom";

import { useActiveCourse } from "./activeCourse";
import { useActiveProfile } from "./activeProfile";
import { api } from "./api";
import { useAuth } from "./auth";
import { onCycleUpdate } from "./behaviorTracking";
import { ZhixueLogo } from "./components/brand/ZhixueLogo";
import { FeedbackEntry } from "./components/FeedbackEntry";
import { localizeEnglishText } from "./localization";
import { countUnreadTeacherMessages } from "./teacherFeedback";
import type { Course, Profile } from "./types";

const HomePage = lazy(() => import("./pages/HomePage").then((module) => ({ default: module.HomePage })));
const ProfilePage = lazy(() => import("./pages/ProfilePage").then((module) => ({ default: module.ProfilePage })));
const LearningPathPage = lazy(() =>
  import("./pages/LearningPathPage").then((module) => ({ default: module.LearningPathPage }))
);
const ResourcesPage = lazy(() => import("./pages/ResourcesPage").then((module) => ({ default: module.ResourcesPage })));
const AnimationDemoPage = lazy(() =>
  import("./pages/AnimationDemoPage").then((module) => ({ default: module.AnimationDemoPage }))
);
const AgentsPage = lazy(() => import("./pages/AgentsPage").then((module) => ({ default: module.AgentsPage })));
const DefenseDemoPage = lazy(() =>
  import("./pages/DefenseDemoPage").then((module) => ({ default: module.DefenseDemoPage }))
);
const EvaluationPage = lazy(() =>
  import("./pages/EvaluationPage").then((module) => ({ default: module.EvaluationPage }))
);
const PersonalCenterPage = lazy(() =>
  import("./pages/PersonalCenterPage").then((module) => ({ default: module.PersonalCenterPage }))
);
const AssessmentCenterPage = lazy(() =>
  import("./pages/AssessmentCenterPage").then((module) => ({ default: module.AssessmentCenterPage }))
);
const StudentOnboardingPage = lazy(() =>
  import("./pages/StudentOnboardingPage").then((module) => ({ default: module.StudentOnboardingPage }))
);

const primaryNavItems: Array<{ to: string; label: string; end?: boolean }> = [
  { to: "/", label: "学习概览", end: true },
  { to: "/profile", label: "我的画像" },
  { to: "/path", label: "学习路径" },
  { to: "/resources", label: "学习资源" },
  { to: "/animation-demo", label: "动画演示" },
  { to: "/assessments", label: "测评中心" },
];

const secondaryNavItems: Array<{ to: string; label: string; end?: boolean }> = [
  { to: "/evaluation", label: "学习评估" },
  { to: "/agents", label: "学习助手" },
  { to: "/personal", label: "个人中心" },
  { to: "/defense-demo", label: "答辩演示" },
];

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 6) return "夜深了";
  if (hour < 12) return "早上好";
  if (hour < 18) return "下午好";
  return "晚上好";
}

function onboardingKey(username?: string) {
  return `student-onboarding-complete:${username ?? "student"}`;
}

export function StudentWorkspace() {
  const navigate = useNavigate();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { user, logout } = useAuth();
  const { activeCourseId, activeCourseName, setActiveCourse } = useActiveCourse();
  const { activeProfileId, setActiveProfileId } = useActiveProfile();
  const [courses, setCourses] = useState<Course[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [unreadFeedbackCount, setUnreadFeedbackCount] = useState(0);
  const [cycleNotice, setCycleNotice] = useState<string | null>(null);

  const refreshUnreadFeedback = useCallback(() => {
    if (activeProfileId == null) {
      setUnreadFeedbackCount(0);
      return;
    }
    void countUnreadTeacherMessages(activeProfileId)
      .then(setUnreadFeedbackCount)
      .catch(() => setUnreadFeedbackCount(0));
  }, [activeProfileId]);

  useEffect(() => {
    refreshUnreadFeedback();
    window.addEventListener("focus", refreshUnreadFeedback);
    return () => window.removeEventListener("focus", refreshUnreadFeedback);
  }, [refreshUnreadFeedback]);

  useEffect(() => {
    let timer: number | null = null;
    return onCycleUpdate((event) => {
      const result = event.detail;
      const messages: string[] = [];
      if (result.profile_update) {
        messages.push(
          `画像已更新至第 ${result.profile_update.profile_version_after} 版`
        );
      }
      if (result.path_update) {
        messages.push(
          `学习路径已调整至第 ${result.path_update.current_stage} 阶段（v${result.path_update.path_version}）`
        );
      }
      if (result.resource_regenerated) {
        messages.push("已为你推送新的阶段资源");
      }
      if (messages.length === 0) return;
      setCycleNotice(messages.join(" · "));
      if (timer != null) {
        window.clearTimeout(timer);
      }
      timer = window.setTimeout(() => setCycleNotice(null), 5000);
    });
  }, []);

  useEffect(() => {
    async function loadBaseData() {
      try {
        setLoading(true);
        const [courseData, profileData] = await Promise.all([api.listCourses(), api.listProfiles()]);
        setCourses(courseData);
        setProfiles(profileData);

        if (courseData.length > 0) {
          if (activeCourseId == null) {
            setActiveCourse({ id: courseData[0].id, name: courseData[0].name });
          } else {
            const matchedCourse = courseData.find((item) => item.id === activeCourseId);
            if (matchedCourse && matchedCourse.name !== activeCourseName) {
              setActiveCourse({ id: matchedCourse.id, name: matchedCourse.name });
            }
          }
        }

        if (profileData.length > 0 && activeProfileId == null) {
          setActiveProfileId(profileData[profileData.length - 1].id);
        }

        const completed = typeof window !== "undefined" && window.localStorage.getItem(onboardingKey(user?.username)) === "true";
        setShowOnboarding(!completed);
      } catch {
        const completed = typeof window !== "undefined" && window.localStorage.getItem(onboardingKey(user?.username)) === "true";
        setShowOnboarding(!completed);
      } finally {
        setLoading(false);
      }
    }

    void loadBaseData();
  }, [
    activeCourseId,
    activeCourseName,
    activeProfileId,
    setActiveCourse,
    setActiveProfileId,
    user?.username,
  ]);

  const displayName = user?.display_name?.trim() || "同学";
  const currentCourseName = useMemo(() => {
    if (activeCourseName) return activeCourseName;
    return courses[0]?.name ?? "数据结构";
  }, [activeCourseName, courses]);

  const hasProfiles = profiles.length > 0;

  function markOnboardingDone() {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(onboardingKey(user?.username), "true");
    }
    setShowOnboarding(false);
  }

  function handleOnboardingComplete(profileId: number, courseId: number, courseName: string) {
    setActiveProfileId(profileId);
    setActiveCourse({ id: courseId, name: courseName });
    markOnboardingDone();
    navigate("/");
  }

  function handleSkipOnboarding() {
    markOnboardingDone();
    navigate("/");
  }

  const allNavItems = [...primaryNavItems, ...secondaryNavItems];

  if (loading) {
    return (
      <div data-role="student" className="flex min-h-screen bg-gradient-to-b from-slate-50 to-emerald-50/80 text-slate-900">
        <div className={`flex-1 p-6 transition-all duration-300 ${sidebarCollapsed ? "lg:ml-[72px]" : "lg:ml-60"}`}>
          <div className="rounded-2xl border border-emerald-100 bg-white p-8 text-sm text-slate-500 shadow-sm">
            正在加载学生工作台…
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-role="student" className="flex min-h-screen bg-gradient-to-b from-slate-50 to-emerald-50/80 text-slate-900">
      {/* 左侧导航 */}
      <aside className={`fixed left-0 top-0 z-40 hidden h-screen flex-col border-r border-slate-200 bg-white shadow-[0_8px_30px_rgba(15,23,42,0.06)] transition-all duration-300 lg:flex ${sidebarCollapsed ? "w-[72px]" : "w-60"}`}>
        <div className={`flex h-16 items-center border-b border-slate-100 ${sidebarCollapsed ? "justify-center px-2" : "px-5"}`}>
          <ZhixueLogo role="student" iconSize={32} showText={!sidebarCollapsed} />
        </div>
        <nav className={`flex-1 space-y-1 py-4 ${sidebarCollapsed ? "px-2" : "px-3"}`}>
          {allNavItems.map((item) => (
            <NavLink
              key={item.to}
              end={item.end}
              to={item.to}
              title={sidebarCollapsed ? item.label : undefined}
              className={({ isActive }) =>
                `relative flex w-full items-center rounded-xl text-sm transition ${sidebarCollapsed ? "justify-center px-2 py-2.5" : "gap-3 px-3 py-2.5"} ${
                  isActive
                    ? "bg-emerald-600 font-medium text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100"
                }`
              }
            >
              {sidebarCollapsed ? item.label.slice(0, 2) : item.label}
              {!sidebarCollapsed && item.to === "/personal" && unreadFeedbackCount > 0 ? (
                <span className="ml-auto flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold text-white">
                  {unreadFeedbackCount > 9 ? "9+" : unreadFeedbackCount}
                </span>
              ) : null}
            </NavLink>
          ))}
        </nav>
        {!sidebarCollapsed && profiles.length > 1 ? (
          <div className="border-t border-slate-100 px-4 py-3">
            <p className="text-xs text-emerald-700 tracking-[0.15em]">活动画像</p>
            <select
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-sm text-slate-900 outline-none"
              onChange={(event) => setActiveProfileId(Number(event.target.value))}
              value={activeProfileId ?? profiles[profiles.length - 1]?.id ?? ""}
            >
              {profiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  画像 {profile.id} · {localizeEnglishText(profile.grade || profile.major || "学生")}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <button
          className="flex items-center justify-center border-t border-slate-100 py-3 text-slate-400 transition hover:text-slate-600"
          onClick={() => setSidebarCollapsed((c) => !c)}
          type="button"
          title={sidebarCollapsed ? "展开导航" : "收起导航"}
        >
          <svg viewBox="0 0 20 20" fill="currentColor" className={`h-5 w-5 transition-transform duration-300 ${sidebarCollapsed ? "rotate-180" : ""}`}>
            <path fillRule="evenodd" d="M12.79 5.23a.75.75 0 01-.02 1.06L8.832 10l3.938 3.71a.75.75 0 11-1.04 1.08l-4.5-4.25a.75.75 0 010-1.08l4.5-4.25a.75.75 0 011.06.02z" clipRule="evenodd" />
          </svg>
        </button>
      </aside>

      {/* 主区域 */}
      <div className={`flex-1 transition-all duration-300 ${sidebarCollapsed ? "lg:ml-[72px]" : "lg:ml-60"}`}>
        {/* 顶栏 */}
        <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b border-slate-200 bg-white/92 px-6 backdrop-blur">
          <div className="lg:hidden">
            <select
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              onChange={(event) => navigate(event.target.value)}
              value={typeof window !== "undefined" ? window.location.pathname : "/"}
            >
              {allNavItems.map((item) => (
                <option key={item.to} value={item.to}>{item.label}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-1 items-center">
            <input
              className="w-full max-w-md rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-500/30"
              placeholder="搜索课程、资源或知识点"
              readOnly
            />
          </div>
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-sm font-medium text-emerald-700">
              {displayName.slice(0, 1)}
            </div>
            <div className="hidden sm:block">
              <p className="text-sm font-medium text-slate-900">{displayName}</p>
            </div>
            <button
              className="rounded-full border border-slate-200 px-3 py-1.5 text-sm text-slate-600 transition hover:bg-slate-50"
              onClick={() => void logout()}
              type="button"
            >
              退出登录
            </button>
          </div>
        </header>

        {cycleNotice ? (
          <div className="sticky top-16 z-20 border-b border-emerald-200 bg-emerald-50 px-6 py-2.5 text-sm text-emerald-800">
            {cycleNotice}
          </div>
        ) : null}

        {/* 页面内容 */}
        <main className="px-6 py-6">
          <Suspense
            fallback={
              <div className="rounded-2xl border border-emerald-100 bg-white p-8 text-sm text-slate-500 shadow-sm">
                页面加载中…
              </div>
            }
          >
            {showOnboarding ? (
              <StudentOnboardingPage
                courseId={activeCourseId}
                courses={courses}
                hasExistingProfile={hasProfiles}
                onComplete={handleOnboardingComplete}
                onSkip={hasProfiles ? handleSkipOnboarding : undefined}
              />
            ) : (
              <Routes>
                <Route path="/" element={<HomePage onFeedbackRead={refreshUnreadFeedback} />} />
                <Route path="/personal" element={<PersonalCenterPage onFeedbackRead={refreshUnreadFeedback} />} />
                <Route
                  path="/profile/reassess"
                  element={
                    <StudentOnboardingPage
                      courseId={activeCourseId}
                      courses={courses}
                      hasExistingProfile={hasProfiles}
                      mode="reassess"
                      onComplete={(profileId, courseId, courseName) => {
                        setActiveProfileId(profileId);
                        setActiveCourse({ id: courseId, name: courseName });
                        navigate("/profile");
                      }}
                      onSkip={() => navigate("/profile")}
                    />
                  }
                />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/path" element={<LearningPathPage />} />
                <Route path="/resources" element={<ResourcesPage />} />
                <Route path="/assessments" element={<AssessmentCenterPage />} />
                <Route path="/animation-demo" element={<AnimationDemoPage />} />
                <Route path="/defense-demo" element={<DefenseDemoPage />} />
                <Route path="/evaluation" element={<EvaluationPage />} />
                <Route path="/knowledge" element={<Navigate replace to="/agents" />} />
                <Route path="/agents" element={<AgentsPage />} />
              </Routes>
            )}
          </Suspense>
        </main>
      </div>
      <FeedbackEntry accent="emerald" roleLabel="学生端" />
    </div>
  );
}
