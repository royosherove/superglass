import { create } from 'zustand'
import { WEB_STANDS } from '../../api/webStands'
import type { WebStand } from '../../api/webStands'
import type { AgentHarness } from '../../remote/agent'
import { savedChoice, saveText } from '../../store/browserMemory'
import { WEB_IN_A_FOLDER, WEB_KEY, WEB_WITH_FILES, WHOLE_WEB_COST } from './webWords'

/**
 * What the agent may read of the web: the person's choice among three stands, made in the chat's header
 * (./WebRow.tsx; docs/agent.md, "The web"). One choice for every agent and every diagram, kept in the browser
 * as the agent, its model and its effort are. It goes with each message about a diagram to an agent that the
 * server gives the web; the server makes of it what the agent is started with.
 */

/**
 * The stand of a person who has made no choice: the pages they name themselves, and no more. A page is a
 * stranger's words in the agent's ear, so the whole web is theirs to turn on.
 */
export const DEFAULT_WEB_STAND: WebStand = 'links'

/**
 * The sentence on what the stand in use can cost, where one is due: while a folder is set, the folder's line for
 * a stand that gives some web; with no folder, the whole web's own line. While files wait and the stand is the
 * whole web, the line says what the message will go with (its links alone) and what that can cost.
 */
export function webCost(stand: WebStand, folderSet: boolean, withFiles = false): string | null {
  if (stand === 'none') return null
  if (withFiles && stand === 'web') return `${WEB_WITH_FILES} ${WEB_IN_A_FOLDER.links}`
  if (folderSet) return WEB_IN_A_FOLDER[stand]
  return stand === 'web' ? WHOLE_WEB_COST : null
}

/** The stand as the browser kept it; the default where it kept none, or a word that is no stand. */
export function savedWebStand(): WebStand {
  return savedChoice(WEB_KEY, WEB_STANDS, DEFAULT_WEB_STAND)
}

interface WebReach {
  stand: WebStand
  choose: (stand: WebStand) => void
}

export const useWebReach = create<WebReach>((set) => ({
  stand: savedWebStand(),
  choose: (stand) => {
    saveText(WEB_KEY, stand)
    set({ stand })
  },
}))

/**
 * The stand a message goes with: the one in use, but a message with files is given no more of the web than the
 * links of the message (the server refuses the whole web with files). The choice that the browser keeps is not turned.
 */
export function standWith(stand: WebStand, withFiles: boolean): WebStand {
  return withFiles && stand === 'web' ? 'links' : stand
}

/**
 * What a turn's request says of the web: the stand in use, for a turn about a diagram to an agent that is given
 * the web. Any other turn names none, and the server gives it none.
 */
export function webAsked(harness: AgentHarness | null, ofDiagram: boolean, withFiles = false): { web?: WebStand } {
  return ofDiagram && harness?.web === true ? { web: standWith(useWebReach.getState().stand, withFiles) } : {}
}
