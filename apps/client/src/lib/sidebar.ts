// The desktop sidebar's collapsed state (a browser-side UI preference).
const COOKIE = "tr_sidebar";

export function readSidebarCollapsed(): boolean {
  return document.cookie.split("; ").includes(`${COOKIE}=collapsed`);
}

export function writeSidebarCollapsed(collapsed: boolean) {
  // biome-ignore lint/suspicious/noDocumentCookie: a plain UI preference; kept as a cookie so existing settings survive.
  document.cookie = `${COOKIE}=${collapsed ? "collapsed" : "open"}; Path=/; Max-Age=31536000; SameSite=Lax`;
}
