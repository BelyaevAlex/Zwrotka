import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import { SiteLayout } from "./components/SiteLayout";
import { Landing } from "./pages/Landing";
import { NotFound } from "./pages/NotFound";
import { DevelopersHome } from "./pages/developers/DevelopersHome";
import { ApiKeysPage } from "./pages/developers/ApiKeysPage";

// Swagger UI is ~1 MB, so the reference docs are loaded only when visited.
const ApiDocsPage = lazy(() => import("./pages/developers/ApiDocsPage"));

export function App() {
  return (
    <Routes>
      {/* The home page has its own header and footer (Zwrotka design). */}
      <Route index element={<Landing />} />
      <Route element={<SiteLayout />}>
        <Route path="developers">
          <Route index element={<DevelopersHome />} />
          <Route
            path="docs"
            element={
              <Suspense fallback={<p className="web-muted">Ładowanie dokumentacji…</p>}>
                <ApiDocsPage />
              </Suspense>
            }
          />
          <Route path="keys" element={<ApiKeysPage />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
