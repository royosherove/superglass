import { create } from 'zustand'
import { AGENT_KINDS, connectSteps, entryGoes, NOT_TRIED } from '../../api/connect'
import type { AgentKind, ConnectFacts, ConnectStep } from '../../api/connect'
import { NAME } from '../../name.mjs'
import { browserKey, savedSwitch, saveSwitch } from '../../store/browserMemory'
import { COPY_COMMAND } from '../connect/words'

/**
 * How an agent of the person's own connects, as the empty chat says it first: two rows for the agent in use, the
 * skill and the tools, each one sentence and one button that copies. What is copied is the dialog's own step
 * (`connectSteps`): nothing is typed here, and nothing of it is drawn (the panel is narrow: the dialog draws
 * the command). Once both are there, or the person put the part away, one line at the end of the empty chat
 * says so and keeps the door to the dialog.
 */

/** The two steps of the dialog that the chat shows, in their order. */
const SHOWN = ['skill', 'tools'] as const
type Shown = (typeof SHOWN)[number]

/** What the server says of a row: it is there, it is not, or the server did not look. */
export type RowFace = 'there' | 'notThere' | 'notKnown'

export interface OwnAgentRow {
  id: Shown
  title: string
  face: RowFace
  says: string
  /** Said beside the title where nobody has carried the step out with this agent; null where somebody has, or it is there. */
  mark: string | null
  /** What the row's button copies, and the button's words, which say what that is: a command, or an entry of several lines. Null where it is there. */
  copy: { text: string; label: string } | null
}

export const COPY_ENTRY = 'Copy the entry'

/** What the one door under the rows says: what is behind it, short enough to stand whole beside "Put away". */
export const MORE_BEHIND = 'Command line, other agents…'

const whoOf = (kind: AgentKind): string => (kind === 'agents' ? 'your agent' : AGENT_KINDS[kind].name)
const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1)

/** What each row says: where it is there, what it does, and how a person checks where the server did not look. */
const SAYS: Record<Shown, { there: (who: string) => string; does: (who: string) => string; check: string }> = {
  skill: {
    there: (who) => `The skill is installed for ${who}.`,
    does: (who) => `Teaches ${who} when and how to use ${NAME.display}.`,
    check: 'If it is already installed, the command says so and changes nothing.',
  },
  tools: {
    there: (who) => `${capital(who)} has the ${NAME.display} tools.`,
    does: (who) => `Gives ${who} the ${NAME.display} tools while this app runs.`,
    check: `To check, ask your agent which ${NAME.display} tools it has.`,
  },
}

/** Said in the line at the end where both are there. */
export const hasBoth = (kind: AgentKind): string => `${capital(whoOf(kind))} has the skill and the ${NAME.display} tools.`

const faceOf = (found: boolean | undefined): RowFace => (found === undefined ? 'notKnown' : found ? 'there' : 'notThere')

function rowOf(step: ConnectStep, id: Shown, kind: AgentKind, face: RowFace): OwnAgentRow {
  const { there, does, check } = SAYS[id]
  const who = whoOf(kind)
  if (face === 'there') return { id, title: step.title, face, says: there(who), mark: null, copy: null }
  // Where an entry is copied and no command, the row says where it goes, in the words of the dialog's note.
  const goes = id === 'tools' ? entryGoes(kind).trim() : ''
  const says = [does(who), goes, face === 'notKnown' ? check : ''].filter((sentence) => sentence !== '').join(' ')
  return { id, title: step.title, face, says, mark: step.tried ? null : NOT_TRIED, copy: { text: step.line, label: step.line.includes('\n') ? COPY_ENTRY : COPY_COMMAND } }
}

/** The two rows for a kind of agent, from what the server says of itself. */
export function ownAgentRows(facts: ConnectFacts, kind: AgentKind): OwnAgentRow[] {
  const found: Record<Shown, boolean | undefined> = { skill: facts.skill.found?.[kind], tools: facts.mcp?.found?.[kind] }
  const steps = connectSteps(facts, kind)
  return SHOWN.flatMap((id) => {
    const step = steps.find((one) => one.id === id)
    return step === undefined ? [] : [rowOf(step, id, kind, faceOf(found[id]))]
  })
}

/** This browser remembers that the person put the part away: kept from that press on, and nothing before it. */
export const OWN_AGENT_AWAY_KEY = browserKey('agent.ownAgentAway')

export const useOwnAgentAway = create<{ away: boolean }>(() => ({ away: savedSwitch(OWN_AGENT_AWAY_KEY, false) }))

export function putOwnAgentAway(): void {
  saveSwitch(OWN_AGENT_AWAY_KEY, true)
  useOwnAgentAway.setState({ away: true })
}
