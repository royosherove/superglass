import { NAME } from '../../name.mjs'

/** What a page says while its files are replaced and once another version of the app runs than it was loaded from, and the command that loads it again. */

export const runsNow = (version: string): string => `${NAME.display} ${version} runs now.`

export const UPDATED_ELSEWHERE = `${NAME.display} was updated. This page still shows the old version.`

/** The id of the command, for the button of the message. */
export const RELOAD_PAGE = 'page.reload'
export const RELOAD_SAYS = 'Reload this page'

/** What is said of a dialog whose files could not be fetched. */
export const NOT_OPENED = {
  /** In the page that was pressed: it loads itself again. */
  updating: 'This window opens after the update, once this page is loaded again.',
  /** With the button that loads the page. */
  otherwise: 'This window could not be opened. Load the page again, then try once more.',
} as const
