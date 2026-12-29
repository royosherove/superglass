import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { FocusEvent, KeyboardEvent } from 'react'
import { runCommand } from '../../commands/registry'
import { explainLabel, explanationOf } from '../../model/explanation'
import { connectorIn, shapeIn } from '../../model/neighbours'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { usePartOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { DecisionsWhole } from '../decisions/CardDecisions'
import { CardWords } from '../explain/CardWords'
import { EXPLAIN_WRITE } from '../explain/commands'
import { useCut } from '../explain/cut'
import type { Cut } from '../explain/cut'
import { Button, Kbd, PopoverAt } from '../kit'
import { contain } from '../kit/layer'
import { LineSays } from '../lineCard/LineSays'
import { LineEnds } from '../neighbours/LineEnds'
import { NeighbourMap } from '../neighbours/NeighbourMap'
import { staysAt } from '../neighbours/stays'
import { itemGone } from '../phases/there'
import { headOf, itemName } from './facts'
import { InsideRow } from './InsideRow'
import { cardSizes, labelOnScreen, shapeOnScreen, stageOnScreen } from './onStage'
import { closeCard, useOpenCard } from './open'
import { openSpot } from './place'
import type { Corner } from './place'
import { ProductSays } from './ProductSays'
import { stageButtons } from './stageButtons'
import { stateSaid } from './stateWords'
import { productOf } from './when'
import type { WhatIsAt, WhatIsItem } from './when'
import './whatIs.css'

/** How far under the point it is given the kit hangs a popover: so far the open card stands from what it is for. */
const BESIDE = 6

/** How large a card is on the page. */
interface Size {
  width: number
  height: number
}

const sameSize = (a: Size, b: Size): boolean => a.width === b.width && a.height === b.height

/**
 * Where the open card stands, as the point the kit hangs it under: at its shape or at a connector's text, as
 * `openSpot` says (./place.ts) for a card of this `size` (null before the card has been on the page); in the
 * upper middle of the window for an item the camera does not see. A card that was opened with the `corner` of
 * the card it takes the place of (a press on a neighbour) stands where that card stood, for as long as
 * `staysAt` says a place there (../neighbours/stays.ts): the kit's gap is taken off its point.
 */
function spotOf(item: WhatIsItem, size: Size | null, corner: Corner | null): { x: number; y: number } {
  const at = 'node' in item ? shapeOnScreen(item.node) : labelOnScreen(item.connector)
  const stage = stageOnScreen() ?? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
  const stays = corner && staysAt(corner, size, stage, at)
  if (stays) return { x: stays.left, y: stays.top - BESIDE }
  if (!at) return { x: window.innerWidth / 2, y: window.innerHeight / 3 }
  return openSpot(at, stage, BESIDE, size)
}

/**
 * A plain key in the open card is the card's own: an arrow scrolls its words and moves no shape, a letter arms
 * no tool. Tab and Esc are the kit's panel's, and a chord with Ctrl, Alt or the command key is still the app's.
 */
function keepPlainKeys(key: KeyboardEvent<HTMLElement>): void {
  if (key.key !== 'Escape' && key.key !== 'Tab' && !key.metaKey && !key.ctrlKey && !key.altKey) key.stopPropagation()
}

/**
 * IN FRONT OF A ROOM the open card is the pointer's, as every card is there: a click presses its link and its
 * row, the wheel scrolls its words, and it has no key of its own but Esc, which the kit's panel hears. Every
 * other key lets it go, as a key lets the pointer's card go (./hands.ts), and is the app's: the clicker's keys
 * turn the slide, Enter among them. So that the key is no part's, the keyboard rests on the card itself and
 * never on a part of it: a link that was clicked keeps no key. `close` closes the card as Esc does. Answers
 * what the card's element wears.
 */
function thePointersAlone(close: () => void) {
  return {
    'data-autofocus': '',
    onKeyDown(key: KeyboardEvent<HTMLElement>): void {
      if (key.key === 'Escape') return
      // The panel walks nothing by Tab: its card is going.
      contain(key)
      close()
    },
    onFocus(focus: FocusEvent<HTMLElement>): void {
      if (focus.target !== focus.currentTarget) focus.currentTarget.focus({ preventScroll: true })
    },
  }
}

/** The words of the open card are never cut: there is no box to measure. */
const WHOLE: Cut = { box: () => {}, cut: false }

/**
 * A person's own words, whole: drawn as the card draws them (the ONE element, with its links and pictures
 * pressed) and never cut. Where they are more than the card may hold they scroll, by the wheel and, with the
 * keyboard on them, by the arrows. `keyboard`: where it stands to them. It `stops` there on Tab's way where they
 * scroll; it `starts` there in a card the pointer opened ("More": the person came to read on, and a press of
 * the pointer arms no link for Enter); `none` in front of a room, where the card has no key.
 */
function AllWords({ shows, keyboard }: { shows: ID | undefined; keyboard: 'stops' | 'starts' | 'none' }) {
  const explanation = useDoc((s) => explanationOf(s.doc, shows))
  const { box, cut: scrolls } = useCut()
  if (!explanation) return null
  const starts = keyboard === 'starts'
  // A stop of Tab where they scroll; where the keyboard starts on them they take it whether they scroll or not.
  const stop = keyboard === 'none' ? undefined : scrolls ? 0 : starts ? -1 : undefined
  return (
    <div ref={box} className="whatis__all" tabIndex={stop} data-autofocus={starts ? '' : undefined} role={scrolls ? 'group' : undefined} aria-label={scrolls ? 'The explanation' : undefined}>
      <CardWords blocks={explanation.blocks} {...WHOLE} />
    </div>
  )
}

/** The door to the dialog that writes the item's explanation, in the words that say what it will do; the item is selected first, since the dialog is for what is selected. */
function EditWords({ item }: { item: WhatIsItem }) {
  const label = useDoc((s) => ('node' in item ? explainLabel(s.doc, [item.node], []) : explainLabel(s.doc, [], [item.connector])))
  const edit = (): void => {
    useUI.getState().select('node' in item ? { nodeIds: [item.node], edgeIds: [] } : { nodeIds: [], edgeIds: [item.connector] })
    runCommand(EXPLAIN_WRITE)
  }
  return (
    <Button size="sm" className="whatis__edit" onClick={edit}>
      {label}
    </Button>
  )
}

/**
 * What the open card shows of `item`, which is called `name`: the card's own parts, the words whole, and at its
 * foot the door to the explanation's dialog and what the keys do. `by`: the hand that opened it; `close` closes
 * it as Esc does; `onSize` hears how large the card is as it comes onto the page.
 */
function Opened({ item, name, by, close, onSize }: { item: WhatIsItem; name: string; by: WhatIsAt['by']; close: () => void; onSize: (size: Size) => void }) {
  const face = useRef<HTMLDivElement | null>(null)
  // Before the first paint: where the card stands follows from how large it is (`OpenCard`).
  useLayoutEffect(() => {
    if (face.current) onSize({ width: face.current.offsetWidth, height: face.current.offsetHeight })
  }, [onSize])
  const shape = usePartOnStage((drawn) => ('node' in item ? shapeIn(drawn.nodes, item.node) : undefined))
  const shows = useDoc((s) => ('node' in item ? shape : connectorIn(s.doc.edges, item.connector))?.explainedBy)
  const presenting = useUI((s) => s.presenting)
  const head = shape ? headOf(shape) : { name, kind: '', sentence: '' }
  const product = productOf(shape)
  const state = shape ? stateSaid(shape) : ''
  // In front of a room every card is the pointer's, whoever opened this one.
  const hand = presenting ? 'pointer' : by
  // A right click on it closes it and is the stage's at that point (its menu; the next slide in front of a
  // room), and the browser's own menu never shows. Its plate is its own: a person asked for this card, and a
  // press on its words gives them the keyboard.
  const [buttons] = useState(() => stageButtons(close, 'card'))
  return (
    // It can hold the keyboard itself: a click on its words leaves the keys with the card, not with the panel around it.
    <div ref={face} className="whatis-face whatis-open__card" tabIndex={-1} data-audience={presenting ? '' : undefined} style={cardSizes(presenting)} {...buttons} {...(presenting ? thePointersAlone(close) : { onKeyDown: keepPlainKeys })}>
      <strong className="whatis__name">{head.name}</strong>
      {head.kind !== '' && <span className="whatis__kind">{head.kind}</span>}
      {product ? <ProductSays product={product} /> : head.sentence !== '' && <span className="whatis__sentence">{head.sentence}</span>}
      {state !== '' && <span className="whatis__state">{state}</span>}
      {'connector' in item && <LineSays connector={item.connector} />}
      <AllWords shows={shows} keyboard={presenting ? 'none' : hand === 'pointer' ? 'starts' : 'stops'} />
      <DecisionsWhole item={item} />
      {shape && <InsideRow shape={shape} by={hand} picture />}
      {shape && <NeighbourMap shape={shape} by={hand} open />}
      {'connector' in item && <LineEnds connector={item.connector} by={hand} />}
      <div className="whatis__foot">
        {/* In front of a room nothing is written, and no key walks the card: the door and Tab's words are there while building. */}
        {!presenting && <EditWords item={item} />}
        <span className="whatis__keys">
          {!presenting && (
            <>
              <Kbd chord="Tab" /> walks what can be pressed,{' '}
            </>
          )}
          <Kbd chord="Escape" /> closes
        </span>
      </div>
    </div>
  )
}

/**
 * Closes the card of `item` in the moment in which another phase comes to hold the stage and does not have the
 * item. It is asked of the phase, never of what is shown: a step of a story hides a shape for a while, and the
 * card stays.
 */
function useGoesWithThePhase(item: WhatIsItem | null): void {
  useEffect(
    () =>
      useUI.subscribe(({ phaseHolds }, before) => {
        if (item === null || phaseHolds === null || phaseHolds.phase === before.phaseHolds?.phase) return
        if (itemGone(useDoc.getState().doc, phaseHolds, item)) closeCard()
      }),
    [item],
  )
}

/**
 * THE OPEN CARD: the card of one shape or connector with the keyboard in it, for a person who builds by keys
 * and for the words that are more than the pointer's card shows ("More"). It stands at the item, under it (at a
 * connector's text), on the kit's popover: Tab walks its links, the row of the diagram inside and the door to
 * the explanation's dialog; its words scroll; a key inside does not let it go; Esc closes it and gives the
 * keyboard back to the stage; a press elsewhere closes it. The keyboard starts on the first thing that can be
 * pressed where keys opened it, and on the words where the pointer did. In front of a room it is the pointer's
 * alone (`thePointersAlone`). It goes when a dialog or the list of commands opens, when the stage moves into a
 * diagram and while a picture is made. It goes with its item: where that is deleted, and where a phase is shown
 * that does not have it (`useGoesWithThePhase`).
 *
 * WHERE IT STANDS follows from how large it is, which only the page knows: it comes under its item, says its
 * size before the first paint, and where it is not whole on the stage there it is stood anew, once, where
 * `openSpot` says. The kit's popover is a new panel at another point, so that card is drawn a second time, and
 * nobody sees the first.
 */
export function OpenCard() {
  const item = useOpenCard((s) => s.item)
  const by = useOpenCard((s) => s.by)
  const corner = useOpenCard((s) => s.corner)
  const [measured, setMeasured] = useState<{ of: WhatIsItem; size: Size } | null>(null)
  const size = measured !== null && measured.of === item ? measured.size : null
  // One spot for one opening: the card holds the keyboard and does not follow the camera.
  const spot = useMemo(() => (item ? spotOf(item, size, corner) : null), [item, size, corner])
  // Said by the card as it comes onto the page. The same size said again, by the card that was stood anew, changes nothing.
  const onSize = useCallback(
    (now: Size) => {
      if (item) setMeasured((was) => (was?.of === item && sameSize(was.size, now) ? was : { of: item, size: now }))
    },
    [item],
  )
  const away = useUI((s) => s.dialog !== null || s.diagramTransition !== null || s.exporting)
  const name = usePartOnStage((drawn) => (item ? itemName(drawn, item) : undefined))
  // What it is for has left the drawing: nothing is left to say.
  const gone = item !== null && name === undefined
  useEffect(() => {
    if (away || gone) closeCard()
  }, [away, gone])
  useGoesWithThePhase(item)
  return (
    <PopoverAt position={name === undefined ? null : spot} onClose={closeCard} label={`What ${name} is`} className="whatis-open">
      {({ close }) => item && name !== undefined && <Opened item={item} name={name} by={by} close={close} onSize={onSize} />}
    </PopoverAt>
  )
}
