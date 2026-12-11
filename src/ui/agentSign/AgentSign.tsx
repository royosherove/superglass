import { useCallback, useEffect, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useLeanInUse } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { usePartsShown } from '../modes/parts'
import { chatOnScreen } from '../voice/where'
import { atWork, useRunHere } from './atWork'
import { usePlace } from './foot'
import { letGo, nextLookAt, saidNow, standsNow } from './says'
import type { Said, Stands } from './says'
import { DISMISS, HEARD_AT_END, HEARD_AT_WORK, SIGN_SAYS } from './words'
import './agentSign.css'

const LONGEST_WAIT_MS = 60_000

/**
 * The sign of an agent at work, over the diagram at the bottom right: its own fixed words and a clock, also where
 * the Agent tab is hidden, for this tab's own agent and for any other that the server says is at work on this
 * diagram. It comes and goes with the run and is never there while someone presents or a picture is taken.
 * Where the simple interface's line says "Agent at work" for the same run, that line is the one sign and this
 * one is not drawn.
 */
export function AgentSign() {
  const run = useRunHere()
  const bare = useUI((ui) => ui.presenting || ui.exporting)
  const chatShown = useUI(chatOnScreen)
  const lean = useLeanInUse()
  const lineSaysIt = usePartsShown()('strip') && lean && atWork(run) && run?.told !== true
  const drawn = !bare && !lineSaysIt
  const [stands, setStands] = useState<Stands | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const look = useCallback(() => {
    const at = Date.now()
    setNow(at)
    setStands((was) => standsNow(was, run, { now: at, mayCome: drawn, chatShown }))
  }, [run, drawn, chatShown])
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

  const said = drawn ? saidNow(stands, run, now) : null
  const heard = said === null ? '' : said.state === 'working' || said.state === 'stopping' ? HEARD_AT_WORK : HEARD_AT_END[said.state]
  return (
    <>
      <div className="chrome-sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="agent-sign-heard">
        {heard}
      </div>
      {said && <Sign said={said} onDismiss={dismiss} />}
    </>
  )
}

function Sign({ said, onDismiss }: { said: Said; onDismiss: () => void }) {
  const [sign, setSign] = useState<HTMLElement | null>(null)
  usePlace(sign)
  const inside = (
    <>
      <span className="agent-sign__dot" aria-hidden="true" />
      <span className="agent-sign__words" aria-hidden="true">
        {SIGN_SAYS[said.state]}
      </span>
      <span className="agent-sign__clock" aria-hidden="true">
        {said.clock}
      </span>
    </>
  )
  if (said.state !== 'failed') {
    return (
      <div ref={setSign} className="agent-sign" data-testid="agent-sign" data-state={said.state}>
        {inside}
      </div>
    )
  }
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return
    // Esc here means "this sign", not the stage's "cancel what you are doing".
    event.preventDefault()
    event.stopPropagation()
    onDismiss()
  }
  return (
    <button
      ref={setSign}
      type="button"
      className="agent-sign"
      data-testid="agent-sign"
      data-state="failed"
      title={DISMISS}
      aria-label={`${SIGN_SAYS.failed}. ${DISMISS}`}
      // Letting the sign go must not pull focus out of whatever the person is typing in.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onDismiss}
      onKeyDown={onKeyDown}
    >
      {inside}
    </button>
  )
}
