import { NAME } from '../../name.mjs'
import type { Way } from './news.ts'

/** Every word of the card that says a newer version is out. The command under them is written in `news.ts`. */

export const newerSays = (latest: string, version: string): string => `A newer ${NAME.display} is out: ${latest}. You have ${version}.`

/** The line over the command, as the command line says it: a copy that npx fetched is not updated, the newer one is used. */
export const runSays = (way: Way): string => (way === 'npx' ? 'To use it, run:' : 'To update, run:')

/** The line under the command, for a copy that npm laid into one project: the command works in that project's folder alone, and the page knows no folder to name. */
export const whereSays = (way: Way): string | null => (way === 'local' ? `Run it in the project folder that has ${NAME.display}.` : null)

/** The name of the list of what is new, for whoever hears the page. */
export const NEWS_NAME = 'What is new'

/** The button that unfolds the lines that do not stand in the card at first, and folds them again. */
export const moreSays = (more: number, open: boolean): string => (open ? 'Show less' : `Show ${more} more`)

export const changelogSays = (latest: string): string => `Changelog of ${latest}`

/** The part on a version in the changelog of that very release: an address to show, which nothing here fetches. The page writes it itself, from the version alone. GitHub names a heading by its letters, digits and hyphens. */
export const changelogAt = (latest: string): string => `https://github.com/royosherove/superglass/blob/v${encodeURIComponent(latest)}/docs/changelog.md#${latest.toLowerCase().replace(/[^0-9a-z-]/g, '')}`

/** The name of the cross: the card stays away for that version. */
export const skipSays = (latest: string): string => `Skip ${latest}`
