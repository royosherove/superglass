/**
 * Where the viewer of an embedded diagram is served, typed once.
 *
 * The script line of a block names this address, and a page that holds the block asks for it for as long as the
 * page stands. This file is plain JavaScript that imports nothing, so the page, the command line, the servers, a
 * build and a script all load it as it stands. No other source file types the address: whatever shows it reads
 * it here.
 */

/** The site that serves the viewer: the pages of the public repository, by the owner and the name that package.json gives it. */
export const VIEWER_BASE = 'https://royosherove.github.io/superglass'

/**
 * The contract of the block, as a part of the path: what a block of this form may hold and how it is read. It
 * is not the version of the app: a release replaces the file under this path, and a block that was pasted
 * before goes on working.
 */
export const BLOCK_CONTRACT = 'v1'

/** The name of the viewer's file under that path. */
export const VIEWER_FILE = 'viewer.min.js'

/** The address that the script line of a block names. */
export const VIEWER_ADDRESS = `${VIEWER_BASE}/${BLOCK_CONTRACT}/${VIEWER_FILE}`

/** Whether that address answers with the viewer. It does since 22 December 2026: the Pages workflow of the repository published it from main. Nothing asks the address to find out. */
export const VIEWER_IS_PUBLISHED = true
