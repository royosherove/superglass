import { VIEWER_FILE } from './blockAddress.mjs'

/**
 * What a page is written with that has the viewer's file beside it and asks no address for it: the name of
 * the file that stands beside every copy of the viewer, and the script line of such a page. Each is typed
 * here once: the build and the command line read them here.
 */

/** The name of the file with the licences of what the viewer's file holds. It ends as plain text, which no browser reads as a page. */
export const NOTICES_FILE = 'viewer.notices.txt'

/** The script line of a page that has the viewer's file beside it: the line of every block, with the file's name alone as its address. */
export const SCRIPT_LINE_BESIDE = `<script async src="${VIEWER_FILE}"></script>`
