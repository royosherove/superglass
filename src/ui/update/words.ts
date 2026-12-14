import { NAME } from '../../name.mjs'
import type { Way } from './news.ts'

/** Every word of the card that says a newer version is out. The command under them is written in `news.ts`. */

export const newerSays = (latest: string, version: string): string => `A newer ${NAME.display} is out: ${latest}. You have ${version}.`

/** The line over the command, as the command line says it: a copy that npx fetched is not updated, the newer one is used. */
export const runSays = (way: Way): string => (way === 'npx' ? 'To use it, run:' : 'To update, run:')

/** The line under the command, for a copy that npm laid into one project: the command works in that project's folder alone, and the page knows no folder to name. */
export const whereSays = (way: Way): string | null => (way === 'local' ? `Run it in the project folder that has ${NAME.display}.` : null)

/** The name of the cross: the card stays away for that version. */
export const skipSays = (latest: string): string => `Skip ${latest}`
