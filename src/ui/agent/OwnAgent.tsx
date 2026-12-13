import { Check, Copy } from 'lucide-react'
import type { ReactNode } from 'react'
import { agentKindOf } from '../../api/connect'
import type { AgentKind } from '../../api/connect'
import { runCommand } from '../../commands/registry'
import { useConnect } from '../connect/store'
import { DIALOG_TITLE } from '../connect/words'
import { Button } from '../kit'
import { useCopy } from '../kit/useCopy'
import { useAgent } from './agent'
import { hasBoth, MORE_BEHIND, ownAgentRows, useOwnAgentAway } from './ownAgentRows'
import type { OwnAgentRow } from './ownAgentRows'
import { harnessInUse } from './store'
import './ownAgentPart.css'

/** The command that opens the dialog "Connect your own agent": the other agents, the prompt, the command line, the API. */
const DIALOG = 'agent.connect'

/**
 * What the empty chat shows of connecting an agent of the person's own, for the agent in use: the part with its
 * two rows, or the one line once both are there or the part was put away. Nothing where no server said how an
 * agent connects. It reads what the status of the top bar keeps asking for, and asks nothing itself.
 */
function useOwnAgent(): { kind: AgentKind; rows: OwnAgentRow[]; both: boolean; steppedBack: boolean } | null {
  const facts = useConnect((s) => s.facts)
  const kind = agentKindOf(useAgent((s) => harnessInUse(s))?.id)
  const away = useOwnAgentAway((s) => s.away)
  if (facts === null) return null
  const rows = ownAgentRows(facts, kind)
  const both = rows.every((row) => row.face === 'there')
  return { kind, rows, both, steppedBack: both || away }
}

/**
 * One row: its title with the button that copies, and one or two sentences. The button stands beside the title,
 * so that it is in sight with the sentence however little room the empty chat has; its words say what it
 * copies, and for a moment after a press how the copy went.
 */
function Row({ row: { id, title, face, says, mark, copy } }: { row: OwnAgentRow }) {
  const copying = useCopy(copy?.text ?? '')
  return (
    <div className="agent__own-row" data-own-step={id} data-own-face={face}>
      <div className="agent__own-head">
        <h4 className="agent__own-step">
          {title}
          {mark !== null && <span className="agent__own-mark">{mark}</span>}
        </h4>
        {copy !== null && (
          <Button size="sm" icon={copying.copied === 'yes' ? <Check /> : <Copy />} onClick={() => void copying.copy()}>
            {copying.says ?? copy.label}
          </Button>
        )}
      </div>
      <p className="agent__own-says">{says}</p>
    </div>
  )
}

/** First in the empty chat: the two rows, the door to the dialog, and the button that puts the part away. */
export function OwnAgentPart({ putAway }: { putAway: ReactNode }) {
  const own = useOwnAgent()
  if (own === null || own.steppedBack) return null
  return (
    <section className="agent__own" aria-label={DIALOG_TITLE} data-agent-own={own.kind}>
      <h3 className="agent__start-title">{DIALOG_TITLE}</h3>
      {own.rows.map((row) => (
        <Row key={row.id} row={row} />
      ))}
      <div className="agent__own-doors">
        <Button size="sm" variant="ghost" data-command={DIALOG} onClick={() => runCommand(DIALOG)}>
          {MORE_BEHIND}
        </Button>
        {putAway}
      </div>
    </section>
  )
}

/** At the end of the empty chat once the part stepped back: the state in a few words, and the door to the dialog. */
export function OwnAgentLine() {
  const own = useOwnAgent()
  if (own === null || !own.steppedBack) return null
  return (
    <button type="button" className="agent__own-line" data-agent-own-line="" data-k-control="" data-command={DIALOG} onClick={() => runCommand(DIALOG)}>
      {own.both ? hasBoth(own.kind) : DIALOG_TITLE}
    </button>
  )
}
