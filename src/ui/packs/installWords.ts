/** The words of the dialog "Install packs from GitHub" (./InstallDialog.tsx). No sentence here is made from a letter of an answer: a pack's name stands in a chip between the parts of a sentence. */

import { SET_WAITS } from '../../extend/icons/kind'

export const TITLE = 'Install packs from GitHub'

/** The folder of a workspace that holds its packs, as the server names it (server/packs.ts), which the page cannot read. */
const PACKS_FOLDER = 'packs'

/** The field's name, and the sentence under it that says what to write. */
export const ADDRESS = 'Address on GitHub'
export const HOW_TO_WRITE = 'Write owner/repo, or owner/repo/folder for one folder, or paste the address that GitHub shows.'

/** The buttons of the foot, and what the one that asks reads while it is answered. */
export const NOT_NOW = 'Not now'
/** What that button reads once an install has said what it did. */
export const CLOSE = 'Close'
export const LOOK = 'Look'
export const LOOKING = 'Looking'
export const INSTALL = 'Install'
export const INSTALLING = 'Installing'

/** Said while the server is asked. */
export const LOOKING_SAYS = 'Looking on GitHub. This can take up to a minute.'
export const INSTALLING_SAYS = 'Installing. This goes on if you close the dialog.'

/** Said where what came is no answer of the server, or nothing came; after an install also how to see what it did. */
export const NOT_ANSWERED = 'The server did not answer. Try again.'
export const SEE_WHAT_WAS_INSTALLED = 'Look at the address again to see what was installed.'

/** The line over the rows: the repository and the folder stand between its parts, each as the server wrote it; where the address named no folder, the repository alone. */
export const CAME_FROM = { before: 'From ', between: ', folder ', after: ':' }

/** Around what the icon set of a pack holds, which is the server's sentence: the set waits to be chosen. */
export const ICON_SET = { before: 'Icon set: ', after: ` ${SET_WAITS}` }

/** What a listener hears the line of a pack's samples called. */
export const SAMPLES = 'Samples'

/** What a listener hears the line called on which a few shapes are drawn in the icon set of a pack. */
export const SET_DRAWN = 'Shapes in its icon set'

/** What a listener hears the lines called that say the views and rules of a pack. */
export const MEMBERS = 'Views and rules'

/** What stands once over those lines of a pack: where the tick under them can add some, and where an install adds none. */
export const MEMBERS_IN_PACK = `${MEMBERS} in this pack.`
export const MEMBERS_SAY = `${MEMBERS_IN_PACK} ${INSTALL} adds none of them.`

/** The tick under those lines, with how many it adds, and what it says beside: what follows, and what follows of a rule. */
export const alsoAdd = (count: number): string => `Also add its views and rules (${count})`
export const ADDED_AT_ONCE = 'Each is switched on at once.'
export const RULE_CHECKS_ALL = 'A rule checks every drawing of the workspace.'

/** What stands over what became of them after an install: the name of their pack is set between the two parts. */
export const membersOf = { before: `${MEMBERS} of `, after: ':' }

/** What stands before the name of a pack in a row that has no tick box. */
export const PACK = 'Pack '

/** What a row says of a pack that is installed as it is. */
export const SAME = 'Installed already: nothing would change.'

/** What it says where some of its views and rules can be added. */
export const STANDS_ALREADY = 'Installed already: its files stay as they are.'

/** What a row says of a pack that would replace one: the name of the one that stands is set between the two parts. */
export const REPLACES = { before: 'Replaces the pack ', after: ` in ${PACKS_FOLDER}/. That one is moved to ${PACKS_FOLDER}/.removed.` }

/** What the dialog says after an install of the packs that it replaced: their names stand between the two parts. */
export const replacedSays = (packs: number): { before: string; after: string } =>
  packs === 1 ? { before: 'Replaced the pack ', after: `. The one that stood is in ${PACKS_FOLDER}/.removed.` } : { before: 'Replaced the packs ', after: `. Those that stood are in ${PACKS_FOLDER}/.removed.` }

/** What the dialog says first after an install that stopped at a pack: how many packs were installed, and how many were not. */
export const stoppedSays = (installed: number, notInstalled: number): string => {
  const were = (packs: number): string => (packs === 1 ? '1 pack was' : `${packs} packs were`)
  if (notInstalled === 0) return installed === 0 ? 'The install stopped.' : `The install stopped: ${were(installed)} installed.`
  if (installed === 0) return notInstalled === 1 ? 'The install stopped: the pack was not installed.' : `The install stopped: none of the ${notInstalled} packs was installed.`
  return `The install stopped: ${were(installed)} installed and ${notInstalled === 1 ? '1 was' : `${notInstalled} were`} not.`
}

/** After an install, and under that sentence: what stands before the names of the packs that were installed, and before the name of each that was not; the server's sentence about a pack stands under its name. */
export const INSTALLED = { before: 'Installed: ', after: '.' }
export const NOT_INSTALLED = 'Not installed: '
