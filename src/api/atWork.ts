/**
 * What the news of who is at work may hold. One place for the server, which sends the news, and for the page,
 * which takes no news that goes beyond it.
 */

/** What a chat's id looks like: the page makes it up, and every request that names a chat is held to this. */
export const CHAT_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
/** That rule in words, for a sentence that refuses an id. */
export const CHAT_ID_SAID = '1 to 64 letters, digits, "-" and "_", starting with a letter or digit'

/** The most chats that a news names: as many as a server can be set to run at once (`maxRunning`), so the list is never cut. */
export const MOST_AT_WORK = 32

/** Where a run came from: the command line, a page of the app, or any other program. */
export const AT_WORK_FROM = ['command', 'page', 'other'] as const
export type AtWorkFrom = (typeof AT_WORK_FROM)[number]
