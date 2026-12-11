import { useState } from "react";

import { AdminDashboardPage } from "./pages/AdminDashboardPage";
import { AuthPage } from "./pages/AuthPage";
import { DataScreenPage } from "./pages/DataScreenPage";
import { TeacherDashboardPage } from "./pages/TeacherDashboardPage";
import { StudentWorkspace } from "./StudentWorkspace";
import { useAuth } from "./auth";

export default function App() {
  const { initialized, user, logout } = useAuth();
  const [showLoginPage, setShowLoginPage] = useState(false);

  if (!initialized) {
    return <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600">正在校验登录状态...</div>;
  }

  if (!user) {
    return showLoginPage ? <AuthPage /> : <DataScreenPage onEnterLogin={() => setShowLoginPage(true)} />;
  }

  if (user.role === "teacher") {
    return <TeacherDashboardPage onLogout={() => void logout()} user={user} />;
  }

  if (user.role === "admin") {
    return <AdminDashboardPage onLogout={() => void logout()} user={user} />;
  }

  return <StudentWorkspace />;
}
