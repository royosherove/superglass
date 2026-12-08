import type { AgentHarness, AgentOption } from '../../remote/agent'
import { agent } from './agent'
import { AS_SET_UP, harnessDescription } from './words'

/**
 * What the three selects of what answers are given (the agent, its model, its effort), wherever they stand: the
 * chat's header draws them, and so does the part "Connections" of Settings. One rule for what a list says,
 * offers and does, so that the two places cannot differ.
 */

/** The value the two selects give "as it is set up": no option of a list has an empty id. */
const NOTHING = ''

/**
 * What the place of a list says where the agent in use has no such list: the model, or the effort, is the
 * agent's own and is not chosen here. The select stands there all the same, switched off, so that choosing
 * another agent lays nothing out anew.
 */
export const ITS_OWN = 'Its own'

/** What the three selects say where the server offers no agent at all. */
const NO_AGENT = 'No agent'

/** The words of the three selects, in the chat's header and in the part "Connections" of Settings. */
export const PICK_WORDS = { agent: 'Agent', model: 'Model', effort: 'Effort' } as const

/**
 * The options of a list as a select shows them: "As it is set up" first, then the agent's own. Where a name is
 * not the program's own word for the option, that word is its second line ("Extra high", then "xhigh").
 */
function optionsOf(list: readonly AgentOption[], what: string, agentName: string) {
  return [
    { value: NOTHING, label: AS_SET_UP, description: `The ${what} ${agentName} is set up with` },
    ...list.map((option) => ({
      value: option.id,
      label: option.name,
      ...(option.name.toLowerCase() === option.id.toLowerCase() ? {} : { description: option.id }),
    })),
  ]
}

/**
 * What the select of the agent is given, in the chat's header and in the part "Connections" of Settings alike:
 * what it says with no agent, the agent in use, the server's agents with what is known of each, and what a pick
 * does.
 */
export function agentPick(harnesses: readonly AgentHarness[], defaultHarness: string | null, inUse: AgentHarness | null) {
  return {
    placeholder: NO_AGENT,
    value: inUse?.id ?? null,
    onChange: agent.chooseHarness,
    options: harnesses.map((h) => ({ value: h.id, label: h.name, description: harnessDescription(h, h.id === defaultHarness) })),
  }
}

/**
 * The same for the select of the model, or of the effort: where the agent in use has no such list it is
 * switched off and says whose the choice is.
 */
export function settingPick(which: 'model' | 'effort', agentName: string | null, list: readonly AgentOption[], chosen: AgentOption | null, onChoose: (id: string | null) => void) {
  const offered = agentName !== null && list.length > 0
  return {
    placeholder: agentName === null ? NO_AGENT : ITS_OWN,
    disabled: !offered,
    value: offered ? (chosen?.id ?? NOTHING) : null,
    onChange: (id: string) => onChoose(id === NOTHING ? null : id),
    options: offered ? optionsOf(list, which, agentName) : [],
  }
}
