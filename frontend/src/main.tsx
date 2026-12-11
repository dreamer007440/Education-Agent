import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import { ActiveCourseProvider } from "./activeCourse";
import { ActiveProfileProvider } from "./activeProfile";
import App from "./App";
import { AuthProvider } from "./auth";
import { DemoModeProvider } from "./demoMode";
import { I18nProvider } from "./i18n";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AuthProvider>
      <I18nProvider>
        <DemoModeProvider>
          <ActiveCourseProvider>
            <ActiveProfileProvider>
              <BrowserRouter>
                <App />
              </BrowserRouter>
            </ActiveProfileProvider>
          </ActiveCourseProvider>
        </DemoModeProvider>
      </I18nProvider>
    </AuthProvider>
  </React.StrictMode>
);
