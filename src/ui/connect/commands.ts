import { agentReach, CONNECT_KEYWORDS, CONNECT_NAMES, CONNECT_TITLE, connectHint, LIVE_EVENTS_HINT, LIVE_EVENTS_KEYWORDS, LIVE_EVENTS_TITLE } from '../../api/connect'
import type { CommandDef } from '../../commands/meta'
import { openConnect, useConnect } from './store'

/**
 * The ways to the dialog "Connect your own agent" from the list of commands and the menus (the status on the
 * top bar runs the first): one for each of its parts. Never greyed: the dialog says where things stand, with
 * no server too. The first one's second line says the state first, so every row that shows it says whether an
 * agent can connect.
 */
export function connectCommands(): CommandDef[] {
  return [
    {
      id: 'agent.connect',
      title: CONNECT_TITLE,
      group: 'Agent',
      keywords: CONNECT_KEYWORDS,
      run: () => openConnect(),
      meta: { hint: () => connectHint(agentReach(useConnect.getState().facts, useConnect.getState().at)), names: CONNECT_NAMES },
    },
    {
      id: 'agent.liveEvents',
      title: LIVE_EVENTS_TITLE,
      group: 'Agent',
      keywords: LIVE_EVENTS_KEYWORDS,
      run: () => openConnect('live'),
      meta: { hint: LIVE_EVENTS_HINT },
    },
  ]
}
