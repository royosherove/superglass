import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { shortcutLabel } from '../../commands/registry'
import { whenSaid } from '../../model/whenSaid'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { CommandButton } from '../chrome/CommandButton'
import { OfferedCommand } from '../chrome/OfferedCommand'
import { readingTime } from '../chrome/toastTiming'
import { useCommand } from '../chrome/useCommand'
import { useWhereKept } from '../chrome/useKeeping'
import { Tooltip } from '../kit'
import { useHearsPointer } from '../linked/restingPointer'
import { ToneIcon } from '../Toasts'
import { toldUpTo, useSaid, wordsAreCut } from './hearer'
import { withoutWayBack } from './lineSays'

/*
 * WHAT WAS LAST SAID, at the right of the simple UI's (UI-v2's) place line: one sentence and at most one button,
 * "Undo" or the command that the saying offers; before the sentence the picture of a deed done or of an error, and none before a plain saying. For
 * its reading time it is a small plate, then quiet words; an error keeps its plate. It stays until the next
 * thing is said. What stands is the model's (./lineSays.ts); the one timer of the plate is this component's
 * own. The saying is read whole there: beside the button it leaves off the sentence that only names the way
 * back, and where it is longer than its cell it goes onto a second line, but for the two largest sizes of the
 * text, where it stays on one (./lean.css). Where its lines do not hold it, the line is told that its words are
 * cut, and "Said earlier" stands beside them (./SaidEarlier.tsx).
 */

/** The undo's command: the one button a saying can carry. */
const UNDO = 'edit.undo'

/** How many letters of a saying keep their room before the place's sentence keeps more than its name (./lean.css). */
const CLAIM = 80

/** The letters that keep their room, with the sign that more follows where the saying is longer: the sheet measures them. */
const claimOf = (words: string): string => (words.length > CLAIM ? `${words.slice(0, CLAIM)}…` : words)

/** The moment a saying was said, as a person says it. */
const when = (at: number): string => whenSaid(new Date(at).toISOString())

/**
 * The words of the saying, whole at a rest of the pointer. Whether their cell cuts them only the browser knows:
 * it is asked as the words are laid and whenever the cell changes its size, and no letter is counted.
 */
function Words({ words, whole }: { words: string; whole: string }) {
  const cell = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const laid = cell.current
    if (!laid) return
    const measure = (): void => wordsAreCut(laid.scrollWidth > laid.clientWidth + 1 || laid.scrollHeight > laid.clientHeight + 1)
    measure()
    // Nothing to watch in a page without layout.
    if (typeof ResizeObserver === 'undefined') return
    const resized = new ResizeObserver(measure)
    resized.observe(laid)
    return () => resized.disconnect()
  }, [words])
  // Words that left the line are not cut.
  useLayoutEffect(() => () => wordsAreCut(false), [])
  return (
    <Tooltip content={whole} side="bottom">
      <span ref={cell} className="lean-said__words">
        {words}
      </span>
    </Tooltip>
  )
}

export function LastSaid() {
  // The button of a saying that offers a command knows where the pointer was before it came.
  useHearsPointer()
  const standing = useSaid((s) => s.said.standing)
  const row = useSaid((s) => s.said.rows.find((one) => one.key === s.said.standing?.key))
  const past = useDoc((s) => s.past)
  const undo = useCommand(UNDO)
  const place = useUI((s) => (s.appMode === 'factory' ? s.factoryView : s.appMode))
  const atRisk = useWhereKept().tone === 'risk'
  const order = standing?.order ?? 0
  const time = row ? readingTime(row.shown, row.tone) : null

  // The hearing that has settled: one heard again is new again. It settles when its reading time is over, at
  // once when another place is opened, and, an error among them, when the kept words turn from at risk to safe.
  // (Adjusted while rendering, which React allows for a component's own state.)
  const [settled, setSettled] = useState(0)
  const [was, setWas] = useState({ place, atRisk })
  if (was.place !== place || was.atRisk !== atRisk) {
    setWas({ place, atRisk })
    if (was.place !== place || (was.atRisk && !atRisk)) setSettled(order)
  }
  useEffect(() => {
    if (order === 0 || time === null) return
    const timer = window.setTimeout(() => setSettled(order), time)
    return () => window.clearTimeout(timer)
  }, [order, time])

  if (!standing || !row) return null
  // The button stands while the step it takes back is the history's last, and "Undo" can run.
  const withUndo = standing.undo !== null && standing.undo === past && undo.enabled
  const words = withUndo ? withoutWayBack(row.shown, shortcutLabel(UNDO)) : row.shown
  return (
    <span className="lean-said" data-testid="lean-said" data-tone={row.tone} data-new={settled === order ? undefined : ''} data-claim={claimOf(words)}>
      <ToneIcon tone={row.tone} />
      <Words words={words} whole={`${row.shown} (${when(row.at)})`} />
      {withUndo && (
        // After the press the keyboard is on the drawing, as after the key.
        <CommandButton command={UNDO} label={undo.title ?? ''} size="sm" tooltipSide="bottom" afterRun={() => (document.activeElement as HTMLElement | null)?.blur()}>
          {undo.title}
        </CommandButton>
      )}
      {!withUndo && standing.action !== undefined && <OfferedCommand key={order} command={standing.action} tooltipSide="bottom" />}
    </span>
  )
}

/**
 * The line's two regions, read out and never seen: one polite, one that interrupts for an error. They are laid
 * empty as the line mounts and told a drawing later (a region that is born with its words in it is not read),
 * and each is emptied before it is told, so that the same sentence said again is told again. Each saying is
 * told once for each time it is heard while the line speaks. Between two tellings a region keeps what it was
 * told, for a person who walks to it, but for a saying that the app took back: its words leave the region as
 * they leave the line. Words that leave are not read out: a region reads out what is added to it.
 */
export function SaidAloud() {
  const told = useSaid((s) => s.said.told)
  const delivered = useSaid((s) => s.delivered)
  const status = useRef<HTMLSpanElement>(null)
  const alert = useRef<HTMLSpanElement>(null)
  /** The words that the regions hold, by the hearing they were told of. */
  const held = useRef(new Map<number, HTMLSpanElement>())

  useLayoutEffect(() => {
    for (const [n, words] of held.current) {
      if (told.some((one) => one.n === n)) continue
      words.remove()
      held.current.delete(n)
    }
    const fresh = told.filter((one) => one.n > delivered)
    if (fresh.length === 0) return
    for (const region of [status.current, alert.current]) region?.replaceChildren()
    held.current.clear()
    const frame = window.requestAnimationFrame(() => {
      for (const one of fresh) {
        const words = document.createElement('span')
        words.textContent = one.words
        ;(one.alert ? alert.current : status.current)?.append(words)
        held.current.set(one.n, words)
      }
      toldUpTo(fresh[fresh.length - 1].n)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [told, delivered])

  return (
    <>
      <span ref={status} className="chrome-sr-only" role="status" aria-live="polite" data-testid="lean-said-status" />
      <span ref={alert} className="chrome-sr-only" role="alert" data-testid="lean-said-alert" />
    </>
  )
}
