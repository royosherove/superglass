/**
 * The words of the row "Web" in the chat's header (./WebRow.tsx; docs/agent.md, "The web"), by the ids of the
 * three stands (src/api/webStands.ts). The browser tests read their words from this file, so it imports the
 * product's name (src/name.mjs, which imports nothing itself), the door of the browser's memory
 * (src/store/browserMemory.ts, which imports that name alone) and nothing else.
 */
import { NAME } from '../../name.mjs'
import { browserKey } from '../../store/browserMemory.ts'

/** Where the browser keeps the stand a person chose. */
export const WEB_KEY = browserKey('agent.web')

/** The three stands as the row offers them: the name a person chooses by, and what the agent may then do. */
export const WEB_WORDS = {
  links: { name: 'Links I paste', does: 'The agent may read the sites whose addresses are in your message, and nothing else of the web.' },
  web: { name: 'The whole web', does: 'The agent may read and search the web as it needs.' },
  none: { name: 'No web', does: 'The agent reads nothing of the web.' },
} as const

/**
 * What a folder of the person's with some of the web can cost, by the stand that gives it: one line under the
 * select while a folder is set. "It" is the agent, which the row is about; the whole of it is docs/agent.md's.
 */
export const WEB_IN_A_FOLDER = {
  links: 'A page you link could get it to leak your files.',
  web: 'A page it reads could get it to leak your files.',
} as const

/** Under the select while files wait and the stand is the whole web: what the message will go with. */
export const WEB_WITH_FILES = 'With files, the agent reads only the links in your message.'

/**
 * What the whole web can cost with no folder set: a page could have the agent read any diagram of the workspace
 * and carry its words to a site. One line under the select; while a folder is set the folder's line stands in
 * its place.
 */
export const WHOLE_WEB_COST = 'A page it reads could get it to leak your drawings.'

/** Why there is nothing to choose for an agent the server gives no web: what the greyed row says of itself. */
export function noWebWords(agentName: string): string {
  return `${agentName} reads nothing of the web: ${NAME.display} has no way to give it the web yet.`
}
