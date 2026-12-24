import { lazy, Suspense } from "react";
import { Routes, Route } from "react-router-dom";
import { GUIDE_ROUTES } from "./GuideRoutes";

const LandingPage = lazy(() => import("./LandingPage"));
const PrivacyPage = lazy(() => import("./PrivacyPage"));
const TermsPage = lazy(() => import("./TermsPage"));
const ChangesPage = lazy(() => import("./ChangesPage"));
const NovedadesPage = lazy(() => import("./NovedadesPage"));

/**
 * Institutional site routes for oikonomia.ar / www.oikonomia.ar
 * Extracted from App.tsx if/return chain to use proper <Routes>.
 */
export default function InstitutionalRoutes() {
  return (
    <Suspense>
      <Routes>
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/tos" element={<TermsPage />} />
        {GUIDE_ROUTES.map(({ path, Component }) => (
          <Route key={path} path={path} element={<Component />} />
        ))}
        <Route path="/changes" element={<ChangesPage />} />
        <Route path="/changes/:version" element={<ChangesPage />} />
        <Route path="/novedades" element={<NovedadesPage />} />
        <Route path="*" element={<LandingPage />} />
      </Routes>
    </Suspense>
  );
}
