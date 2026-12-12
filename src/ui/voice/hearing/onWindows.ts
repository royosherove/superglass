/**
 * Whether this browser is on Windows. The browser is asked each time, not once as the page loads: a page that
 * was told its computer before it drew answers by what it was told.
 */
export function onWindows(): boolean {
  return /^Win|Windows/.test(navigator.platform || navigator.userAgent || '')
}
