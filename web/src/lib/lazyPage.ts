import { lazy, type ComponentType } from "react";

const KEY = "page-reload";   // set while the one automatic reload is under way (this tab only)

/** Marks the automatic reload as used; false if it already was, or if the browser won't let us remember it. */
function claimReload(): boolean {
  try {
    if (sessionStorage.getItem(KEY)) return false;
    sessionStorage.setItem(KEY, "1");
    return sessionStorage.getItem(KEY) === "1";
  } catch { return false; }
}
function clearReload() {
  try { sessionStorage.removeItem(KEY); } catch { /* storage blocked: nothing was saved */ }
}

/**
 * `lazy` for pages. Each deploy replaces the page files, so a copy of the site from before it can ask for one that's
 * gone. Reload once to pick up the new site; if the file still doesn't load, the error goes to PageBoundary.
 */
export function lazyPage(load: () => Promise<{ default: ComponentType }>) {
  return lazy(async () => {
    try {
      const m = await load();
      clearReload();
      return m;
    } catch (e) {
      // offline, a reload would only swap the site for the browser's own error page
      if (!navigator.onLine || !claimReload()) throw e;
      window.location.reload();
      return new Promise<never>(() => {});   // keep the spinner up until the reload happens
    }
  });
}
