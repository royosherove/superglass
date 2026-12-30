import { NAME } from '../../name.mjs'
import type { Way } from './news.ts'
import type { Step } from './press.ts'

/** Every word of the card that says a newer version is out, and of the update that a press in it begins. The command under them is written in `news.ts`. */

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

export const PRESS_NAME = 'Update and restart'

/** Over the button: what is kept and what stops, and what npm changes in a project of the person. */
export const beforeSays = (way: Way): string[] => ['Your drawings and chats are kept; what is playing stops.', ...(way === 'local' ? ['npm changes the package.json and the lock file of your project, and removes packages that package.json does not list.'] : [])]

/** Over the button, once a press began nothing. */
export const notYetSays = (why: string): string => `Not yet. ${why}`

export const updatingSays = (version: string): string => `Updating to ${version}.`

export const STEP_SAYS: Readonly<Record<Step, string>> = {
  waiting: 'Getting ready…',
  fetching: 'Downloading. This can take a few minutes.',
  proving: 'Checking that it runs on this computer…',
  installing: 'Installing…',
  checking: 'Checking the installed version…',
  skill: 'Updating the skill of your agents…',
  restarting: 'Starting again…',
}

/** Under the step, in the page that was pressed: what a person can do, and what happens at the end. */
export const WHILE_IT_RUNS = 'You can keep drawing. This page reloads at the end.'

export const PRESS_AGAIN = 'Try again'

/** Why a press began nothing, where the server did not say it. */
export const NOT_ANSWERED = 'The server did not answer. Try again in a moment.'
/** The server went silent in the middle of an update. */
export const SILENT = 'The server does not answer any more. Start it again in a terminal, the way you started it before.'

/** Why the page does not load itself again, or a press begins nothing. */
export const HOLDS = {
  film: 'A picture or a video is being saved.',
  message: 'A message in a chat is not sent yet.',
  hand: 'You are still working on this page.',
  unsaved: 'Something on this page is not saved yet.',
} as const
