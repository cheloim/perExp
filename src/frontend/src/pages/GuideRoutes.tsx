import { lazy } from "react";

const GuidePage = lazy(() => import("./GuidePage"));
const GuideBudgetingPage = lazy(() => import("./GuideBudgetingPage"));
const GuideSmartImportPage = lazy(() => import("./GuideSmartImportPage"));
const GuideTelegramBotPage = lazy(() => import("./GuideTelegramBotPage"));
const GuideAIAnalysisPage = lazy(() => import("./GuideAIAnalysisPage"));
const GuideFamilyGroupsPage = lazy(() => import("./GuideFamilyGroupsPage"));
const GuideInvestmentsPage = lazy(() => import("./GuideInvestmentsPage"));
const GuideCategoriesPage = lazy(() => import("./GuideCategoriesPage"));
const GuideRecurringPage = lazy(() => import("./GuideRecurringPage"));

/**
 * Single source of truth for public /guide/* routes, shared by the app and
 * the institutional site so every topic lands on its dedicated guide page.
 */
export const GUIDE_ROUTES = [
  { path: "/guide", Component: GuidePage },
  { path: "/guide/budgeting", Component: GuideBudgetingPage },
  { path: "/guide/smart-import", Component: GuideSmartImportPage },
  { path: "/guide/telegram-bot", Component: GuideTelegramBotPage },
  { path: "/guide/ai-analysis", Component: GuideAIAnalysisPage },
  { path: "/guide/family-groups", Component: GuideFamilyGroupsPage },
  { path: "/guide/investments", Component: GuideInvestmentsPage },
  { path: "/guide/categories", Component: GuideCategoriesPage },
  { path: "/guide/recurring", Component: GuideRecurringPage },
] as const;
