import { useRef } from 'react'
import { agentReach, NETWORK_WARNING, REACH_WORDS } from '../../api/connect'
import { CONNECTS_SHORT } from '../../factory/words/leanLines'
import { CommandButton } from '../chrome/CommandButton'
import { useFreeRoom } from '../chrome/freeRoom'
import { PICTURES } from '../connect/ConnectStatus'
import { useConnect } from '../connect/store'
import { DIALOG_TITLE, PRESS_FOR } from '../connect/words'

/** "Connect your own agent to this app…" (src/ui/connect/commands.ts): its dialog holds the prompt and the steps. Never grey. */
const CONNECT = 'agent.connect'

const WORDED = Object.keys(REACH_WORDS) as (keyof typeof REACH_WORDS)[]

/**
 * Its forms, the roomiest first: the classic plug's long words; the simple UI's own short ones; where the room
 * holds neither (the largest text), the plug alone, which names the state for a screen reader and says its
 * sentence at a rest as every form does (./lean.css draws each by the room's form). The classic plug's own short
 * words, "Agents: yes", are no form here: beside the head's name they answer a question that nobody asked.
 */
const FORMS = ['long', 'short', 'picture'] as const

/** What each cell of words says of a state. */
const SAYS = {
  label: (state: keyof typeof REACH_WORDS): string => REACH_WORDS[state].label,
  short: (state: keyof typeof REACH_WORDS): string => CONNECTS_SHORT[state],
}

/**
 * In the head of the chat's sheet of the simple UI (UI-v2), between the name "Agent" and "Close": whether an
 * agent of the person's own can connect, in the classic plug's own words and with its picture, on a button whose
 * one press opens the classic dialog with the prompt and the steps. (That status is wanted up front, with
 * the steps at a press on it. In the simple UI "Agent" of the top line opens the chat: so
 * the steps are two presses from the top line.)
 *
 * It stands in the room the name and "Close" leave and is laid in the roomiest of its three forms that this room
 * holds, by the house's measured fit (../chrome/freeRoom.ts); the forms' rules are the folder's own, written a
 * second time (the classic plug's hang on the top bar's room: ../connect/connect.css).
 *
 * It reads the plug's store and never watches it: "Agent" of the top line watches for as long as that line
 * stands, and the end of a second watch would stop the one beat. Until the first answer is in nothing of it is
 * drawn and its place is kept (./lean.css): every wording of a form stands in one cell, as on the classic plug,
 * so that nothing beside it moves when the answer comes. What it says at a rest is the classic plug's sentence,
 * made here a second time (../connect/ConnectStatus.tsx makes it inside its component).
 */
export function AgentConnects() {
  const facts = useConnect((s) => s.facts)
  const known = useConnect((s) => s.known)
  const at = useConnect((s) => s.at)
  const reach = agentReach(facts, at)
  const Picture = PICTURES[reach.state]
  const told = [reach.detail, facts?.reach === 'network' ? NETWORK_WARNING : '', PRESS_FOR].filter(Boolean).join(' ')
  const room = useRef<HTMLDivElement>(null)
  useFreeRoom(room, FORMS)
  /** Every wording of a form in one cell, as wide as the longest. */
  const cell = (form: keyof typeof SAYS) => (
    <span className={`chrome-swap lean-connects__${form}`}>
      {WORDED.map((state) => (
        <span key={state} aria-hidden="true" data-current={known && state === reach.state ? '' : undefined}>
          {SAYS[form](state)}
        </span>
      ))}
    </span>
  )
  return (
    <div ref={room} className="lean-connects" data-testid="lean-connects" data-state={known ? reach.state : 'unknown'}>
      <CommandButton command={CONNECT} label={told} icon={<Picture />} size="sm" tooltipSide="bottom" aria-label={`${reach.label}. ${DIALOG_TITLE}`}>
        {cell('label')}
        {cell('short')}
      </CommandButton>
    </div>
  )
}
