import { usePreloadState } from "../startup";

/**
 * Full-screen loading shown inside the app when it is entered (e.g. from the landing page)
 * before startup preloading has finished. Matches the index.html splash.
 */
export function AppLoading() {
  const { done, total } = usePreloadState();
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div className="app-loading" role="status" aria-live="polite" aria-label="Ładowanie aplikacji">
      <img className="app-loading__logo" src="/icons/icon.svg" alt="" />
      <div className="app-loading__name">BottleMap</div>
      <div className="app-loading__spinner" aria-hidden="true" />
      <div className="app-loading__progress">Ładowanie… {pct}%</div>
    </div>
  );
}
