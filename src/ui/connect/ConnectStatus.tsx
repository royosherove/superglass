import { Plug, PlugZap, Unplug } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { agentReach, NETWORK_WARNING, REACH_WORDS } from '../../api/connect'
import type { ReachState } from '../../api/connect'
import { useFreeRoom } from '../chrome/freeRoom'
import { Button, Tooltip } from '../kit'
import { connect, openConnect, useConnect } from './store'
import { DIALOG_TITLE, PRESS_FOR } from './words'
import './connect.css'

/** One picture a state, so that no state is told by its colour alone. */
export const PICTURES: Record<ReachState, LucideIcon> = { cannot: Unplug, can: Plug, heard: PlugZap }

const WORDED = Object.keys(REACH_WORDS) as (keyof typeof REACH_WORDS)[]

/** Its forms, the roomiest first: the long words, the short ones, the plug alone, which is never left out (./connect.css draws each). */
const FORMS = ['long', 'short', 'picture'] as const

/**
 * The status on the top bar, after the menus, in both interfaces and every view: whether an agent the person
 * runs themselves can connect to this app. It stands in the room the bar leaves free and is the first thing of
 * the bar to give way (ui/chrome/freeRoom.ts): its plug with its words where that room holds them, else the
 * plug alone, which says the state by its form (in, or pulled). A press opens the dialog with the prompt and
 * the steps. Until the first answer is in it says nothing: its place is kept, and no word is shown that the
 * next moment takes back.
 */
export function ConnectStatus() {
  const facts = useConnect((s) => s.facts)
  const known = useConnect((s) => s.known)
  const at = useConnect((s) => s.at)
  useEffect(() => connect.watch(), [])
  const room = useRef<HTMLSpanElement>(null)
  useFreeRoom(room, FORMS)

  const reach = agentReach(facts, at)
  const Picture = PICTURES[reach.state]
  /** Every wording of a form in one cell: the cell is as wide as the longest, so the bar never moves with the state. */
  const cell = (form: 'label' | 'short') => (
    <span className={`chrome-swap chrome-connect__${form}`}>
      {WORDED.map((state) => (
        <span key={state} aria-hidden="true" data-current={known && state === reach.state ? '' : undefined}>
          {REACH_WORDS[state][form]}
        </span>
      ))}
    </span>
  )
  const told = known ? [reach.detail, facts?.reach === 'network' ? NETWORK_WARNING : '', PRESS_FOR].filter(Boolean).join(' ') : DIALOG_TITLE
  return (
    <span className="chrome-top__free">
      <span ref={room} className="chrome-top__room">
        <Tooltip content={told} side="bottom">
          <Button
            variant="ghost"
            size="sm"
            icon={<Picture />}
            className="chrome-connect"
            data-state={known ? reach.state : 'unknown'}
            // The words first, as on the screen; then what a press does.
            aria-label={known ? `${reach.label}. ${DIALOG_TITLE}` : DIALOG_TITLE}
            onClick={() => openConnect()}
          >
            {cell('label')}
            {cell('short')}
          </Button>
        </Tooltip>
      </span>
    </span>
  )
}
