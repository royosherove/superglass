import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ID } from '../../model/types'
import { breakMarks } from '../../scene/breakpoints/markAt'
import { BADGE_UNDER } from '../../scene/factory/badgeRules'
import { stageBars, textBoxes } from '../../scene/factory/stageText'
import { waitCardBox } from '../../scene/factory/waitSource'
import { useUI } from '../../store/uiStore'
import { Boundary } from '../Boundary'
import { messageBoxes } from '../chrome/toastPointer'
import { boxesOverlap } from '../kit/placement'
import type { Box, PlaceOptions } from '../kit/placement'
import { Portal } from '../kit/Portal'
import { layerSignBox } from '../layerSign/box'
import { offersBox } from '../suggest/box'
import { cardSizes, shapeOnScreen, stageOnScreen } from '../whatIs/onStage'
import { around, AT_SHAPE, cardPlace, FROM_EDGE, hangingAt } from '../whatIs/place'
import type { CardSpot, Corner } from '../whatIs/place'
import { followPointer, hoverPlaced, hoverShown, hoverTookPlace, onBreakMark } from './follow'
import { ownNamesOnStage } from './ownName'
import { SHORT_FORMS, watchRows } from './rows'
import type { ShortForm } from './rows'
import { ShortLines } from './StopRows'
import { useStopFacts } from './useStopFacts'
import './watch.css'

/**
 * The sides of the box round the stopped shape and its mark that the hover tries in turn: the card's own (under
 * it, above it, beside its middle), then beside it from its top and up to its foot, as far from it as the card
 * stands: the hover is small, and where the stage's bars leave no room under or above a shape there is often
 * room beside it. THEN THE SAME SIDES A LITTLE FURTHER (`FURTHER`), before any shorter form: in a crowded drawing
 * the names of the shapes next to the stopped one hang round it, and a place clear of them says every row.
 */
const sidesAt = (gap: number): PlaceOptions[] => [
  ...AT_SHAPE.map((one) => ({ ...one, gap })),
  ...(['right', 'left'] as const).flatMap((side) => (['start', 'end'] as const).map((align) => ({ side, align, gap }))),
]
/** How much further from the shape and its mark the second ring of sides stands, in pixels: past a name that hangs beside them. */
const FURTHER = 64
const NEAR = AT_SHAPE[0].gap ?? 0
const AT_STOP: readonly PlaceOptions[] = [...sidesAt(NEAR), ...sidesAt(NEAR + FURTHER)]
const UNDER_OR_ABOVE: readonly PlaceOptions[] = (['bottom', 'top'] as const).map((side) => ({ side, align: 'start', gap: NEAR }))

/**
 * Under and above `spot`, pushed along it until a hover `width` wide is whole on the `stage`: where the stopped
 * shape stands near an edge of the stage, the places from its left edge or up to its right one are cut by that
 * edge, and what is left of `AT_STOP` may all be taken (the stop's own message lies under a shape more often
 * than not). Tried after `AT_STOP` and before any shorter form: the nearest place that says every row. None where
 * neither is cut.
 */
function pushedIn(spot: Box, width: number, stage: Box): CardSpot[] {
  const least = stage.left + FROM_EDGE
  const most = stage.left + stage.width - FROM_EDGE - width
  return [spot.left, spot.left + spot.width - width]
    .filter((left) => left < least || left > most)
    .map((left) => ({ at: { ...spot, left: Math.min(Math.max(left, least), most), width }, tries: UNDER_OR_ABOVE }))
}

/**
 * Where the hover stands, found the way the card "What … is" finds its place (`cardPlace`): at the box round
 * the stopped shape and its mark (`AT_STOP`, then `pushedIn`), whole on the stage, off the scene's texts first.
 * What else it keeps off is of two kinds, in this one list:
 * - HARD, never lain on while a place is free, and what a shorter form is asked for (an answer with `freeUpTo`):
 *   the stage's bars as that card gathers them (the selection's tools, the card that steps, the view's card), the
 *   mark, the shape's picture and the texts that hang at them but for its own name (its line of numbers, a
 *   neighbour's name).
 * - SOFT, kept off while a place is clear of them and NEVER a reason for fewer rows:
 *   the app's messages (the stop's own says what the hover's head says) and the stopped shape's own
 *   readable name (the head says it). Where no place is clear of them the hover stands where it would with
 *   neither, drawn over them (watch.css).
 * `last`: the shortest form stands where it is put: there the bars give way before the shape and its mark.
 * Null where there is no stage or the mark of the stop is not on it.
 */
function hoverPlace(shape: ID, size: { width: number; height: number }, last: boolean): Corner | null {
  const stage = stageOnScreen()
  const mark = breakMarks().find((one) => one.stopped)
  if (!stage || !mark) return null
  const onWindow = (box: { x: number; y: number; width: number; height: number }): Box => ({ left: stage.left + box.x, top: stage.top + box.y, width: box.width, height: box.height })
  const body = shapeOnScreen(shape)
  const own = [onWindow(mark.box), ...(body ? [body] : [])]
  const spot = around(own[0], own.slice(1))
  const texts = textBoxes().map(onWindow)
  const wait = waitCardBox()
  const names = ownNamesOnStage(shape).map(onWindow)
  const ownName = (text: Box): boolean => names.some((name) => boxesOverlap(text, name))
  const hanging = hangingAt(spot, texts, BADGE_UNDER)
  const soft = [...messageBoxes(), ...hanging.filter(ownName)]
  const bars = [...stageBars().map(onWindow), ...(wait ? [onWindow(wait)] : []), layerSignBox(), offersBox()].filter((box) => box !== null)
  const never = [...own, ...hanging.filter((text) => !ownName(text))]
  const spots: [CardSpot, ...CardSpot[]] = [{ at: spot, tries: AT_STOP }, ...pushedIn(spot, size.width, stage)]
  const clear = cardPlace(spots, size, stage, [texts, [...soft, ...bars, ...never]])
  if (clear.freeUpTo === undefined) return clear
  return cardPlace(spots, size, stage, last ? [texts, bars, never] : [texts, [...bars, ...never]])
}

function Hover({ shape }: { shape: ID }) {
  const facts = useStopFacts()
  const presenting = useUI((s) => s.presenting)
  const card = useRef<HTMLDivElement | null>(null)
  // A hover that is given back begins where it stood, in the form it had (`commandRan` of ./follow.ts); every other begins whole, with no place.
  const [form, setForm] = useState<ShortForm>(() => hoverPlaced()?.form ?? SHORT_FORMS[0])
  const [corner, setCorner] = useState<Corner | null>(() => hoverPlaced()?.corner ?? null)
  // A HOVER THAT IS UP KEEPS ITS PLACE: its place is asked as it comes, in the first
  // of its forms that has room, and never again while it is up. A message that comes, moves or goes after that
  // lies under it where they meet (watch.css) and moves it by no pixel; it is placed anew when it next comes.
  useLayoutEffect(() => {
    if (corner) return
    const shown = card.current
    const shorter = SHORT_FORMS[SHORT_FORMS.indexOf(form) + 1]
    const stands = shown && hoverPlace(shape, { width: shown.offsetWidth, height: shown.offsetHeight }, shorter === undefined)
    if (!stands) return
    // The last resort is a shorter form, never nothing: the shortest stands where it is put.
    if (stands.freeUpTo !== undefined && shorter !== undefined) setForm(shorter)
    else {
      setCorner(stands)
      hoverTookPlace({ form, corner: stands })
    }
  }, [shape, form, corner])
  if (!facts || facts.stop.shape !== shape) return null
  const list = watchRows(facts)
  return (
    <Portal>
      <div
        ref={card}
        className="whatis-face watch-hover"
        role="status"
        data-form={form}
        data-audience={presenting ? '' : undefined}
        data-placing={corner ? undefined : ''}
        style={{ left: corner?.left ?? 0, top: corner?.top ?? 0, ...cardSizes(presenting) }}
      >
        <span className="watch-head">
          <strong className="watch-head__shape">{list.head.shape}</strong>
          {list.head.work !== '' && <span className="watch-head__work">{list.head.work}</span>}
        </span>
        <ShortLines list={list} form={form} />
      </div>
    </Portal>
  )
}

/**
 * The hover of a paused breakpoint (a pointer that rests on a breakpoint where a run has stopped is shown
 * the run's values there): with a run stopped at a breakpoint, the pointer at rest on the stop's red sign
 * brings, with no press, what the run has there: the shape and the piece of work, then the shape now, what the
 * piece has spent, what happens next and the run so far (./rows.ts; three lines in large letters before a
 * room). On the stopped shape itself the same rows stand at the head of its card (./StopRows.tsx). It is of the
 * page and not of the scene: in no picture, taking no pointer and no key; ./follow.ts says when it comes and
 * goes, the stage's room reads it where it stands (`watch-hover` of src/stageRoom/ranks.ts).
 */
export function WatchHover() {
  useEffect(followPointer, [])
  const shape = useSyncExternalStore(onBreakMark, hoverShown)
  return <Boundary name="What the run has at a stop">{shape !== null && <Hover key={shape} shape={shape} />}</Boundary>
}
