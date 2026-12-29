import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { flushSync } from 'react-dom'
import { useRun } from '../../../factory'
import { MIXED_TIP, namerOf, sayFilling, sayLucks, sayLucksTip, sayMixedOnCard, sayRunOfThose, sayWhyNot, tallyDigest } from '../../../factory/lucks'
import { useLucks, wantLucks } from '../../../factory/lucks/live'
import { TONE_COLORS } from '../../../model/factory'
import { useDoc } from '../../../store/docStore'
import { saidInUse } from '../../chrome/leanPlace'
import { Tooltip } from '../../kit'
import { useGraphAsDrawn } from '../../lineCard/graphAsDrawn'
import { LuckChooser } from './LuckChooser'
import { LucksPair } from './LucksPair'
import { roomUnderCard, stageOfCard, standsIn } from './room'
import type { BlockHeights, Stands } from './room'
import './lucks.css'

export interface LucksLineProps {
  /**
   * The card's short form. The count's sentence stands in both forms while no what-if is on the stage; with
   * one, in the unfolded form alone: the short card then has the verdict's lines about the what-if.
   * The small line about the expectations stands in the unfolded form, and in the short form
   * where the verdict above is one sentence. And in the short form both give way, the small line
   * first, wherever the card with them would leave the legend under it its title alone (by measure).
   * All three so that the legend beside the card keeps its sentence.
   */
  short: boolean
}

/**
 * What the card that stands is of: whether its run has a what-if, and its luck. It is the record's own answer,
 * and while the next run (or the run it is compared with) is worked out, the answer of the card that stands
 * dimmed meanwhile: the card's own rule, so that the block and its small line go and come in the same step as
 * the verdict's lines.
 */
function useCardStands(): { whatIf: boolean; luck: number | null } {
  const whatIf = useRun((s) => s.run?.whatIf !== undefined)
  const luck = useRun((s) => s.run?.seed ?? null)
  const working = useRun((s) => s.status === 'working' || s.status === 'old' || (s.status === 'ready' && s.comparing !== null && s.comparing.what !== 'kept' && s.comparing.run === null))
  const [stood, setStood] = useState({ whatIf, luck })
  if (!working && (stood.whatIf !== whatIf || stood.luck !== luck)) setStood({ whatIf, luck })
  return working ? stood : { whatIf, luck }
}

/** The verdict's block on Simulate's card, which the count stands after, and its second sentence there (`Scorecard.tsx`). */
const VERDICT = '[data-part="verdict"]'
const SECOND = '.sim-card-more'

/**
 * Where the count stands on the SHORT card, read off the page itself after every drawing of the card and before
 * the browser paints (the count is drawn inside the card, so it is drawn again whenever the card is), and again
 * when the stage is another size:
 *
 * - `second`: the verdict that stands above the block has a second sentence. Read off the card and
 *   not off the count, so that the small line of a LAST count goes in the step in which the verdict turns to two
 *   sentences (after an edit), not a count later.
 * - `stands`: what of the count the legend's room allows (`standsIn`): all of it, the block without
 *   its small line, or nothing. The block's two heights are measured where it is drawn; with other words it is
 *   drawn whole once more, measured, and taken out again before anyone sees it where it does not fit.
 *
 * `block`: the count's block where it is drawn; `body`: what the block says without its small line, null while
 * it draws nothing; `small`: the small line as the count's own summary has it, null where there is none. In the
 * unfolded form nothing gives way.
 */
function usePlace(block: RefObject<HTMLDivElement | null>, short: boolean, body: string | null, small: string | null): { stands: Stands; second: boolean } {
  const [stands, setStands] = useState<Stands>('all')
  const [second, setSecond] = useState(false)
  /** The block's heights for the words it has now at the width the card has now, and what the card keeps between two of its parts. */
  const known = useRef<BlockHeights & { key: string; gap: number }>({ key: '', gap: 0 })
  const look = useRef<(observed: boolean) => void>(() => {})

  useLayoutEffect(() => {
    look.current = (observed) => {
      if (!short || body === null) return
      // Told by an observer, a change is drawn before this frame is painted; inside React's own work it is anyway.
      const set = (change: () => void): void => (observed ? flushSync(change) : change())
      const el = block.current
      if (el) {
        const above = el.previousElementSibling
        const now = above !== null && above.matches(VERDICT) && above.querySelector(SECOND) !== null
        if (now !== second) {
          // The small line comes or goes with it: measured in the drawing that follows.
          set(() => setSecond(now))
          return
        }
      }
      const line = second ? null : small
      const room = roomUnderCard()
      if (room === null) {
        if (stands !== 'all') set(() => setStands('all'))
        return
      }
      const key = `${room.width}|${body}|${line ?? ''}`
      if (known.current.key !== key) known.current = { key, gap: known.current.gap }
      let without = room.height
      if (el) {
        const height = el.getBoundingClientRect().height
        const gap = Number.parseFloat(getComputedStyle(el.parentElement ?? el).rowGap) || 0
        known.current.gap = gap
        // With no small line to say, the block is one drawing in both forms.
        if (stands === 'all' || line === null) known.current.all = height
        if (stands === 'say' || line === null) known.current.say = height
        without += height + gap
      }
      const next = standsIn(without, known.current.gap, known.current)
      if (next !== stands) set(() => setStands(next))
    }
    look.current(false)
  })

  // The stage is another size (the window, the dock): the legend's room is another.
  useLayoutEffect(() => {
    if (!short || typeof ResizeObserver === 'undefined') return
    const stage = stageOfCard()
    if (!stage) return
    const observer = new ResizeObserver(() => look.current(true))
    observer.observe(stage)
    return () => observer.disconnect()
  }, [short])

  return { stands: short ? stands : 'all', second: short && second }
}

/** The fill line shows from this long after the ask: a count that lands sooner says nothing on its way. */
const FILL_AFTER = 300

/** True from `FILL_AFTER` after the count in hand was asked. */
function useLate(askedAt: number | null): boolean {
  const [late, setLate] = useState<number | null>(null)
  useEffect(() => {
    if (askedAt === null) return
    const timer = setTimeout(() => setLate(askedAt), Math.max(0, FILL_AFTER - (performance.now() - askedAt)))
    return () => clearTimeout(timer)
  }, [askedAt])
  return askedAt !== null && late === askedAt
}

/**
 * The count over forty runs, after the verdict's block on Simulate's card (the owner's feature "lucks"):
 * "Over 40 runs: keeps up on 37, falls behind at Inbox on 3 (runs 4, 15, 20)." One block with the
 * verdict's bar at its side in the plain tone, two lines tall from the moment a count is asked; in it the fill
 * line, or the last sentence standing muted, then the sentence, and small under it where an expectation is met
 * on some lucks and not on all (in the short form only where the verdict above is one sentence). In the short
 * form the small line, and then the block, give way where the legend under the card would otherwise be left its
 * title alone (`usePlace`): the count then stands in the unfolded card. It never sets
 * `aria-busy` and never dims the card. A screen reader hears the sentence once, when it lands: the status it
 * listens to is ONE element from the moment a count is asked, empty or with the last sentence, and the sentence
 * lands in it (a status put into the page together with its words is not reliably said). With nothing counted
 * and nothing to say of why, no element at all; and none in the short form while a what-if is on the stage,
 * where it shows no count and so asks for none.
 */
export function LucksLine({ short }: LucksLineProps) {
  const card = useCardStands()
  const away = card.whatIf && short
  // Before the first paint: what the store held for another scenario is put right before anything of it is drawn.
  // In the short form it shows no count of a run with a what-if: none is asked for the moment such a run lands.
  useLayoutEffect(() => (away ? undefined : wantLucks(() => !(short && useRun.getState().run?.whatIf !== undefined))), [away, short])
  // A shape's name is read where it is said: a rename shows at once.
  useDoc((s) => s.doc)
  const state = useLucks((s) => s.state)
  const done = useLucks((s) => s.done)
  const of = useLucks((s) => s.of)
  const tally = useLucks((s) => s.tally)
  const last = useLucks((s) => s.last)
  const stage = useLucks((s) => s.stage)
  const why = useLucks((s) => s.why)
  const askedAt = useLucks((s) => s.askedAt)
  const ms = useLucks((s) => s.ms)
  const late = useLate(state === 'filling' ? askedAt : null)
  const digest = useMemo(() => (tally ? tallyDigest(tally) : undefined), [tally])
  const bar = { borderInlineStartColor: TONE_COLORS.plain }

  // A shape reads in the count as it reads in the verdict above it.
  const name = namerOf(useGraphAsDrawn())
  // The count that is current; while the next one is on its way, the last one, muted.
  const shown = state === 'none' ? null : state === 'in' ? tally : last
  const sentence = shown ? sayLucks(shown, name, stage) : null
  // The small line as the count has it: in the short form it gives way where the verdict of that luck has a second sentence.
  const counted = shown ? sayMixedOnCard(shown, short, card.luck) : null
  // What the block says, null where it draws nothing: no count and no reason, or every luck gives the same totals.
  const body = away ? null : state === 'none' ? why : state === 'in' && sentence === null ? null : (sentence ?? '')
  const block = useRef<HTMLDivElement>(null)
  const place = usePlace(block, short, body, counted)
  // And as the card has it: none under a verdict that stands with a second sentence, none where the legend has no room for it.
  const mixed = place.second || place.stands !== 'all' ? null : counted

  if (away || place.stands === 'none') return null
  if (state === 'none') {
    if (why === null) return null
    return (
      <div ref={block} className="lucks-line" data-part="lucks" data-form={short ? 'short' : 'whole'} data-lucks-why={why} style={bar}>
        <p className="lucks-why">{sayWhyNot(why)}</p>
      </div>
    )
  }

  // Every luck gives the same totals: nothing is said, and the block gives its place back.
  if (state === 'in' && sentence === null) return null
  // The tooltip: what the count is, then the lucks of every group but the first, each a line of its own (the
  // kit's tooltip is one paragraph: a line break in a string would run them together). No words, no tooltip.
  const tip =
    shown && sentence !== null
      ? sayLucksTip(shown, name).map((line) => (
          <span key={line} className="lucks-tip-line">
            {line}
          </span>
        ))
      : ''

  return (
    <div ref={block} className="lucks-line" data-part="lucks" data-form={short ? 'short' : 'whole'} data-lucks={state} data-lucks-done={done} data-lucks-ms={ms ?? undefined} data-lucks-digest={digest} style={bar}>
      {state === 'filling' && sentence === null && late && (
        <p className="lucks-fill" aria-hidden="true">
          {sayFilling(done, of)}
        </p>
      )}
      <Tooltip content={tip}>
        <p className="lucks-say" role="status">
          {sentence}
        </p>
      </Tooltip>
      {/* The luck on the stage, at the end of the sentence: a press opens the lucks to choose from. */}
      {state === 'in' && shown !== null && stage !== null && <LuckChooser label={sayRunOfThose(shown, stage)} look="text" />}
      {/* With a what-if on the stage, unfolded: the what-if beside "No what-if" over the same lucks. */}
      {!short && card.whatIf && state === 'in' && <LucksPair />}
      {mixed !== null && (
        <Tooltip content={saidInUse(MIXED_TIP)}>
          <p className="lucks-mixed">{mixed}</p>
        </Tooltip>
      )}
    </div>
  )
}
