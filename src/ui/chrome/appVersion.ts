/**
 * The version of the app that this page is: the `version` of package.json, written into the page when it is built
 * or served (the one `define` of vite.config.ts). The page asks no server for it and keeps it nowhere. There is
 * nothing to fall back on: a page that was given no version does not load.
 *
 * The app's mark alone reads it (./AppMark.tsx): nothing of it is in a drawing, a file or anything sent.
 */
declare const __APP_VERSION__: string

export const APP_VERSION: string = __APP_VERSION__
