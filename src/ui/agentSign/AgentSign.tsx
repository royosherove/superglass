import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { runCommand } from '../../commands/registry'
import { useUI } from '../../store/uiStore'
import { useAgent } from '../agent/agent'
import { useCommand } from '../chrome/useCommand'
import { Button } from '../kit/Button'
import { agentSignKeptOff, chatOnScreen } from '../voice/where'
import { atWork, useRunHere } from './atWork'
import type { Run } from './atWork'
import { openWay, runOfElsewhere, useRunsElsewhere, waysThere, whereSaid, workSaid } from './elsewhere'
import type { Elsewhere } from './elsewhere'
import { usePlace } from './foot'
import { letGo, nextLookAt, saidNow, standsNow } from './says'
import type { Said, Stands } from './says'
import { hear, offer, setUnfolded, unfoldedNow, usePageSeen, useTail, useTailStore } from './tail'
import { DISMISS, HEARD_AT_END, HEARD_AT_WORK, HEARD_ELSEWHERE, HIDE_WAY, HIDE_WORK, SHOW_WAY, SHOW_WHY, SHOW_WORK, SIGN_SAYS } from './words'
import { useWorkspaceNews } from './workspaceNews'
import './agentSign.css'

const LONGEST_WAIT_MS = 60_000
/** The command that the card's one button of this tab's own run runs, and whose title the button says. */
const STOP_AGENT = 'agent.stop'

/**
 * The sign of an agent at work, over the diagram at the bottom right: its own fixed words and a clock, also where
 * the Agent tab is hidden, for this tab's own agent and for any other that the server says is at work on this
 * diagram, the same in the simple interface and in the classic one: nothing else says that an agent is at work
 * there. It comes and goes with the run and is never there while someone presents or a picture is taken. A
 * press on the sign unfolds a card above it with the last things that the agent did and,
 * for a run that this tab started, the button that stops it. An agent that works in another diagram of the
 * workspace is said too, with that diagram's name: its card holds a button that opens the diagram, and nothing
 * opens by itself.
 */
export function AgentSign() {
  useWorkspaceNews()
  const here = useRunHere()
  const elsewhere = useRunsElsewhere()
  const [stands, setStands] = useState<Stands | null>(null)
  const [now, setNow] = useState(() => Date.now())
  // The run on this diagram comes first, until its end has left the sign: then the sign is of the first run elsewhere.
  const hereIsSaid = here !== null && (atWork(here) || saidNow(stands, here, now) !== null)
  const first = elsewhere[0]
  const run = useMemo(() => (hereIsSaid || first === undefined ? here : runOfElsewhere(first)), [hereIsSaid, here, first])
  const bare = useUI(agentSignKeptOff)
  const chatShown = useUI(chatOnScreen)

  const look = useCallback(() => {
    const at = Date.now()
    setNow(at)
    setStands((was) => standsNow(was, run, { now: at, mayCome: !bare, chatShown }))
  }, [run, bare, chatShown])
  // Every look is a timer's: at once when what the sign reads has changed, and at the next moment something is due.
  useEffect(() => {
    const timer = setTimeout(look, 0)
    return () => clearTimeout(timer)
  }, [look])
  useEffect(() => {
    const next = nextLookAt(stands, run, now)
    if (next === null) return
    // Never longer than a minute: a timer holds no delay of weeks, which a clock that was put back would ask for.
    const timer = setTimeout(look, Math.min(Math.max(0, next - Date.now()), LONGEST_WAIT_MS))
    return () => clearTimeout(timer)
  }, [stands, run, now, look])

  const dismiss = (): void => {
    const at = Date.now()
    setNow(at)
    setStands((was) => letGo(was, at))
  }

  const said = bare ? null : saidNow(stands, run, now)
  const heardAtWork = run?.elsewhere ? HEARD_ELSEWHERE[elsewhere.length > 1 ? 'several' : 'one'] : HEARD_AT_WORK
  const heard = said === null ? '' : said.state === 'working' || said.state === 'stopping' ? heardAtWork : HEARD_AT_END[said.state]
  return (
    <>
      <div className="chrome-sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="agent-sign-heard">
        {heard}
      </div>
      {said && run && <Sign said={said} run={run} elsewhere={elsewhere} onDismiss={dismiss} />}
    </>
  )
}

/**
 * The sign as a card: its row at the foot, where the sign stands, and above it, once unfolded, the last things
 * that the agent did and why it did not finish. Every line is a text that `tailLine` wrote, never markup. The
 * row is a button where a press does something: at work it unfolds and folds the card; after a failure it shows
 * why, then lets the sign go. A row that holds the keyboard when a press stops doing anything stays a button,
 * one that does nothing, until the keyboard leaves it. While agents work in other diagrams the sign counts
 * them in, and the unfolded card holds a button for each of those diagrams, under the lines; above the one
 * button of the one agent that the sign names stands that diagram's whole name. The card of a run that this tab
 * started holds "Stop the agent" right above the row, where nothing that comes or goes above it moves it: it
 * runs the command, is grey from its press to the end, and hands the keyboard to the row when it stops taking
 * a press or leaves.
 */
function Sign({ said, run, elsewhere, onDismiss }: { said: Said; run: Run; elsewhere: readonly Elsewhere[]; onDismiss: () => void }) {
  const [sign, setSign] = useState<HTMLElement | null>(null)
  const narrow = usePlace(sign)
  const seen = usePageSeen()
  const [held, setHeld] = useState(false)
  const row = useRef<HTMLButtonElement>(null)
  const keyboardOnStop = useRef(false)
  const tail = useTail(run)
  const chosen = useTailStore((state) => state.chosen)
  const quiet = useTailStore((state) => state.quiet)
  const failed = said.state === 'failed'
  const works = said.state === 'working' || said.state === 'stopping'
  const onStage = run.elsewhere !== true
  const ways = works ? waysThere(onStage, elsewhere) : []
  const where = whereSaid(onStage, elsewhere)
  const unfolds = (tail.known || ways.length > 0) && !narrow
  const unfolded = unfolds && unfoldedNow(run, { chosen, quiet })
  const pressed = failed || (works && unfolds)
  // Stop is offered for the run that this tab started and for no other: the run that the command stops.
  const stops = unfolded && works && run.told !== true
  const stopAsked = useAgent((agent) => agent.stopping !== null)
  const stopSays = useCommand(STOP_AGENT).title
  // The keyboard is not dropped onto the page when the button under it turns grey or leaves: the row takes it.
  const stopTakes = stops && !stopAsked
  useEffect(() => {
    if (stopTakes || !keyboardOnStop.current) return
    keyboardOnStop.current = false
    row.current?.focus()
  }, [stopTakes])
  // The mark of a row whose press unfolds or folds the card: not where the press lets the sign go.
  const marked = pressed && unfolds && (works || !unfolded)

  // The command that unfolds the card is there for a sign that a press unfolds, of an agent that works on this diagram.
  const offered = pressed && unfolds && onStage
  useEffect(() => {
    offer(offered ? run.key : null)
    return () => offer(null)
  }, [offered, run.key])
  // A run of another chat is listened to only while its card shows its lines on a page that is seen.
  const hears = unfolded && works && seen ? run.hears : undefined
  useEffect(() => {
    hear(hears === undefined ? null : { key: run.key, hears })
    return () => hear(null)
  }, [hears, run.key])

  const press = failed && (unfolded || !unfolds) ? onDismiss : () => setUnfolded(run, !unfolded)
  const shows = onStage ? { show: SHOW_WORK, hide: HIDE_WORK } : { show: SHOW_WAY, hide: HIDE_WAY }
  const does = failed ? (unfolded || !unfolds ? DISMISS : SHOW_WHY) : unfolded ? shows.hide : shows.show
  const words = said.state === 'working' ? workSaid(onStage, elsewhere) : SIGN_SAYS[said.state]
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !(failed || unfolded)) return
    // Esc here means "this sign", not the stage's "cancel what you are doing".
    event.preventDefault()
    event.stopPropagation()
    if (failed) onDismiss()
    else setUnfolded(run, false)
  }
  const inside = (
    <>
      <span className="agent-sign__dot" aria-hidden="true" />
      <span className="agent-sign__words" aria-hidden="true">
        {words}
      </span>
      <span className="agent-sign__clock" aria-hidden="true">
        {said.clock}
      </span>
      {marked && <span className="agent-sign__mark" aria-hidden="true" />}
    </>
  )
  const lines = unfolded ? tail.lines : []
  const why = unfolded && failed ? tail.why : null
  return (
    <div ref={setSign} className="agent-sign" data-testid="agent-sign" data-state={said.state} data-unfolded={unfolded ? '' : undefined}>
      {(lines.length > 0 || why !== null) && (
        <ol className="agent-sign__lines">
          {lines.map((line, at) => (
            // The lines move up as new ones come: a line is its place in the list.
            <li key={at}>{line}</li>
          ))}
          {why !== null && <li className="agent-sign__why">{why}</li>}
        </ol>
      )}
      {unfolded && ways.length > 0 && (
        <div className="agent-sign__ways">
          {where !== null && <div className="agent-sign__where">{where}</div>}
          {ways.map((way) => (
            <Button key={way.diagram} size="sm" onMouseDown={(event) => event.preventDefault()} onClick={() => openWay(way.diagram)}>
              {way.says}
            </Button>
          ))}
        </div>
      )}
      {stops && (
        <div className="agent-sign__stop">
          <Button
            size="sm"
            disabled={stopAsked}
            data-command={STOP_AGENT}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runCommand(STOP_AGENT)}
            onKeyDown={onKeyDown}
            onFocus={() => {
              keyboardOnStop.current = true
              setHeld(true)
            }}
            onBlur={() => {
              keyboardOnStop.current = false
              setHeld(false)
            }}
          >
            {stopSays}
          </Button>
        </div>
      )}
      {pressed || held ? (
        <button
          ref={row}
          type="button"
          className="agent-sign__row"
          title={pressed ? does : undefined}
          aria-label={pressed ? `${words}. ${does}` : words}
          aria-disabled={pressed ? undefined : true}
          aria-expanded={unfolds ? unfolded : undefined}
          // A press on the sign must not pull focus out of whatever the person is typing in.
          onMouseDown={(event) => event.preventDefault()}
          onClick={pressed ? press : undefined}
          onKeyDown={pressed ? onKeyDown : undefined}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
        >
          {inside}
        </button>
      ) : (
        <div className="agent-sign__row">{inside}</div>
      )}
    </div>
  )
}
