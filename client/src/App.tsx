import { Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { RequireAuth } from "./components/RequireAuth";
import { ScrollToTop } from "./components/ScrollToTop";
import { AboutPage } from "./pages/AboutPage";
import { AdminPage } from "./pages/AdminPage";
import { ContactPage } from "./pages/ContactPage";
import { DashboardPage } from "./pages/DashboardPage";
import { CoursePlayerPage } from "./pages/CoursePlayerPage";
import { FAQPage } from "./pages/FAQPage";
import { GradebookPage } from "./pages/GradebookPage";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage";
import { HomePage } from "./pages/HomePage";
import { InstructorResourcesPage } from "./pages/InstructorResourcesPage";
import { InstructorProjectsPage } from "./pages/InstructorProjectsPage";
import { InstructorSessionsPage } from "./pages/InstructorSessionsPage";
import { LearnerPortalPage } from "./pages/LearnerPortalPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { MyPortfolioPage } from "./pages/MyPortfolioPage";
import { PortfolioPage } from "./pages/PortfolioPage";
import { RegisterAccountPage } from "./pages/RegisterAccountPage";
import { ResetPasswordPage } from "./pages/ResetPasswordPage";
import { RegisterInterestPage } from "./pages/RegisterInterestPage";
import { ServicesPage } from "./pages/ServicesPage";
import { TrainingPage } from "./pages/TrainingPage";

export default function App() {
  return (
    <Routes>
      <Route
        element={
          <>
            <ScrollToTop />
            <Layout />
          </>
        }
      >
        <Route path="/" element={<HomePage />} />
        <Route path="/services" element={<ServicesPage />} />
        <Route path="/training" element={<TrainingPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/faq" element={<FAQPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/register-interest" element={<RegisterInterestPage />} />
        <Route path="/register" element={<RegisterAccountPage />} />
        <Route path="/portfolio/:ref" element={<PortfolioPage />} />
        <Route path="/learner-portal" element={<LearnerPortalPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route
          path="/dashboard"
          element={
            <RequireAuth>
              <DashboardPage />
            </RequireAuth>
          }
        />
        <Route
          path="/my-portfolio"
          element={
            <RequireAuth role="learner">
              <MyPortfolioPage />
            </RequireAuth>
          }
        />
        <Route
          path="/gradebook"
          element={
            <RequireAuth>
              <GradebookPage />
            </RequireAuth>
          }
        />
        <Route
          path="/learn/:cohortId"
          element={
            <RequireAuth role="learner">
              <CoursePlayerPage />
            </RequireAuth>
          }
        />
        <Route
          path="/admin"
          element={
            <RequireAuth role="admin">
              <AdminPage />
            </RequireAuth>
          }
        />
        <Route
          path="/instructor/resources"
          element={
            <RequireAuth role="instructor">
              <InstructorResourcesPage />
            </RequireAuth>
          }
        />
        <Route
          path="/instructor/projects"
          element={
            <RequireAuth role="instructor">
              <InstructorProjectsPage />
            </RequireAuth>
          }
        />
        <Route
          path="/instructor/sessions"
          element={
            <RequireAuth role="instructor">
              <InstructorSessionsPage />
            </RequireAuth>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
