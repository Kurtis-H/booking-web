// Pull request previews live under the demo, at /booking-web/pr/<number>/. GitHub Pages
// serves one 404.html for the whole site, the main demo's, so a link straight into a
// preview's page (/booking-web/pr/84/shop) is answered by the main demo. These two steps
// get it to the right app: the main demo sends it to the preview's front door with the
// path in ?path=, and the preview puts the path back before the router starts.

const PREVIEW = /^(\/booking-web\/pr\/\d+\/)(.*)$/;

export type PreviewStep = { redirect: string } | { replace: string } | null;

export function previewStep(
  base: string,
  pathname: string,
  search: string,
  hash: string,
): PreviewStep {
  const m = PREVIEW.exec(pathname);
  if (m && m[1] !== base) {
    return { redirect: `${m[1]}?path=${encodeURIComponent(m[2]! + search + hash)}` };
  }
  const path = new URLSearchParams(search).get("path");
  if (path !== null && pathname === base) {
    // Only a path inside this app: never a full URL or another site.
    const clean = path.replace(/^\/+/, "");
    if (/^[a-z]+:|^\/\//i.test(path)) return null;
    return { replace: base + clean };
  }
  return null;
}
