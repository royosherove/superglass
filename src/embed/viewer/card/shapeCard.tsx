import { addAfterEffect } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { create } from 'zustand'
import type { ID } from '../../../model/types'
import { onPeeked, peekedNow } from '../../../peek/peeked'
import { stageOnPage } from '../../../scene/bridge'
import { modelKeeps } from '../../../scene/miniature/state'
import { stageIsAReaders } from '../../../scene/readersStage'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { ScreenRect } from '../../../ui/inspector/anchor'
import { HOVER_DELAY } from '../../../ui/kit/Tooltip'
import { hearTheFrame } from '../frameHearing'
import { PLATE } from '../plateLook'
import { typedIntoAField } from '../readerBarActs'
import { pageFlow } from '../../../ui/neighbours/flowPlace'
import { SIDES } from '../../../ui/neighbours/map'
import { useReducedMotion } from '../../../ui/tutorials/useReducedMotion'
import { USUAL_STAY_MS } from '../../../ui/whatIs/staysFor'
import { handGoes, handLeaves, handMoves, rowsAre } from './cardHand'
import { CARD_WIDTH, cornerFor, FROM_EDGE, roomForACard, UNDER_THE_BAR } from './cardPlace'
import type { CardPlace, Size } from './cardPlace'
import { GAP, mapRows, UNDER_A_RULE } from './cardMap'
import { cardSays } from './cardSays'
import type { CardSays } from './cardSays'
import { cardTellsTheWay } from './cardTellsTheWay'
import { shapeInFrame } from './shapeInFrame'
import { boxesThatStand } from './whatStands'
import { rowsThatFit } from './wholeRows'
import { hasNeighbours, worthACard } from './worthACard'

/**
 * The card of a shape of an embedded diagram: what the shape is, for a reader whose pointer rests on it. It
 * says what `cardSays` answers (./cardSays.ts) as text and nothing else: the name, the kind and its sentence,
 * the state, the words that a person wrote about the shape, the small map of what comes in and what goes out
 * (./cardMap.tsx), and a row for the diagram inside the shape. The words of a person are one row of plain
 * text under a rule, six lines at the most: a link in them reads as its words and is nothing to press, and a
 * picture reads as what it shows. A shape of which there is no more to say than its name has no card (./worthACard.ts). It
 * stands in a corner of the frame, clear of the bar of the reader and of the plate that says where the reader is
 * (./cardPlace.ts, ./whatStands.ts), and clear of what the small model of the diagram inside keeps of the stage
 * once that has come (src/scene/miniature/state.ts). In a frame too low for all of it, it is cut at a whole row
 * and its last row says that more is there (./wholeRows.ts). While it stands drawn and lists a neighbour, the
 * drawing shows which way the connectors of its shape carry: the card tells the place of the page
 * (./cardTellsTheWay.ts), and wears no mark of it itself. While the pointer is on the row of a neighbour in
 * its small map, that neighbour is marked on the drawing (./cardHand.ts) and the row wears the colours of what
 * is selected; the view does not move.
 *
 * It comes for the shape that the stage lights under the pointer, once the pointer has rested there for as
 * long as a tooltip of the app waits. It stays while the pointer is on its shape or on the card itself, and
 * for the usual second of the app after the pointer has left both, so that a hand crosses from the shape to
 * the card; another shape takes its place after a rest of its own. It goes at once when the pointer leaves the
 * frame, at a press, on the card too, at a key, at a touch and when the page moves the frame in its window,
 * and stays away until a mouse or a pen moves again with no button held: a finger brings no card. At a turn of
 * the wheel and at any move of the view it goes and the rest begins anew, as on the canvas. A shape that the
 * reader went to by "Find" counts as pointed at though no mouse points, until a press, a touch, a key or
 * another shape that the stage lights; a key that is typed into a field is the field's and takes no card
 * away. It comes and goes at once, with no move. Once it stands in its corner it takes the pointer, so that
 * the stage lights nothing under it; it holds nothing to press and takes no keyboard. A screen reader is told the head of the card, its name and its kind, without
 * haste, by a line of its own: the card itself is in no region that is spoken, so the words of a person are
 * not read aloud.
 */

/** Whether a card is drawn now: what yields to it asks here (../turnHint.tsx). */
export const useCardStands = create<{ stands: boolean }>(() => ({ stands: false }))

/** The whole frame, over the stage: no press meets it. The card in it takes the pointer once it stands in its corner. */
const OVER_THE_STAGE: CSSProperties = { position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }
/** What a screen reader is told when it has nothing else to say: in the page, and not drawn. */
const SPOKEN: CSSProperties = { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }

/** The room between the edge of the card and its rows and the height of a row of one line, in px. */
const PAD = 8
const ROW = 19

const CARD: CSSProperties = {
  ...PLATE,
  position: 'absolute',
  boxSizing: 'border-box',
  width: `${CARD_WIDTH}px`,
  maxHeight: `calc(100% - ${UNDER_THE_BAR + FROM_EDGE}px)`,
  overflow: 'hidden',
  padding: `${PAD}px 10px`,
  display: 'flex',
  flexDirection: 'column',
  gap: `${GAP}px`,
  lineHeight: `${ROW}px`,
  overflowWrap: 'anywhere',
}
/** Laid out to be measured, and not drawn until its corner is known; never drawn where no corner has room for it. */
const NOT_PLACED: CSSProperties = { top: 0, left: 0, visibility: 'hidden' }
const NAME: CSSProperties = { fontSize: '15px', fontWeight: 600 }
const KIND: CSSProperties = { color: 'GrayText' }
/**
 * The words of a person: under a rule, which tells them from the rows of the app, and six lines at the most,
 * cut at a whole line; a card that is too tall never makes the row lower.
 */
const WORDS: CSSProperties = { ...UNDER_A_RULE, flex: 'none', display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 6, overflow: 'hidden' }

/** What stands before the name of the diagram inside a shape. */
export const HOLDS = 'Diagram inside'
/** The last row of a card that the frame is too low for. */
export const CUT_SHORT = '… and more'

const frameNow = (): Size => ({ width: window.innerWidth, height: window.innerHeight })
/** A box of the frame as one word: two are the same where the shape has not moved. */
const placeWord = (shape: ID): string => JSON.stringify(shapeInFrame(shape))

/** The rows of the card, in the order read; each is a child of the card. `marked`: the neighbour that is marked on the drawing. */
function rowsOf(says: CardSays, marked: ID | null): ReactElement[] {
  return [
    <span key="name" style={NAME}>
      {says.name}
    </span>,
    ...(says.kind ? [<span key="kind" style={KIND}>{says.kind}</span>] : []),
    ...(says.sentence ? [<span key="sentence">{says.sentence}</span>] : []),
    ...(says.state ? [<span key="state">{says.state}</span>] : []),
    ...(says.words
      ? [
          <span key="words" style={WORDS}>
            <bdi>{says.words}</bdi>
          </span>,
        ]
      : []),
    ...(hasNeighbours(says) ? mapRows(says.map, marked) : []),
    ...(says.inside
      ? [
          <span key="inside" style={UNDER_A_RULE}>
            {HOLDS}: <bdi>{says.inside.name}</bdi> · <bdi>{says.inside.shapes}</bdi>
          </span>,
        ]
      : []),
  ]
}

/** What the small model keeps of the stage, as boxes in the frame. */
function inTheFrame(kept: ReturnType<typeof modelKeeps>): ScreenRect[] {
  const stage = stageOnPage()
  if (!stage) return []
  return kept.map(({ x, y, width, height }) => {
    const from = stage.toPage(x, y)
    return { left: from.x, top: from.y, right: from.x + width, bottom: from.y + height }
  })
}

/** How tall a card may be in a frame: from under the bar of the reader to the lower edge. */
const tallAtMost = (frame: Size): number => frame.height - UNDER_THE_BAR - FROM_EDGE

function CardOf({ shape, says, pointerOn }: { shape: ID; says: CardSays; pointerOn: (is: boolean) => void }) {
  const marked = useSyncExternalStore(onPeeked, peekedNow)?.shape ?? null
  const rows = useMemo(() => rowsOf(says, marked), [says, marked])
  const card = useRef<HTMLDivElement>(null)
  /** How many rows are drawn, once all of them are laid out and measured. */
  const [whole, setWhole] = useState<{ of: CardSays; rows: number } | null>(null)
  const [place, setPlace] = useState<CardPlace | null>(null)
  const drawn = whole?.of === says ? whole.rows : null
  /** What the small model keeps, as the last picture of the stage left it: the model comes after the card, which then stands clear of it. */
  const [model, setModel] = useState(modelKeeps)
  useEffect(() => addAfterEffect(() => setModel(modelKeeps())), [])
  useLayoutEffect(() => {
    const laid = card.current
    if (!laid || drawn !== null) return
    const bottoms = [...laid.children].map((row) => (row as HTMLElement).offsetTop + (row as HTMLElement).offsetHeight)
    setWhole({ of: says, rows: rowsThatFit(bottoms, tallAtMost(frameNow()) - (laid.offsetHeight - laid.clientHeight) - PAD, GAP + ROW) })
  }, [says, drawn])
  useLayoutEffect(() => {
    const box = shapeInFrame(shape)
    const laid = card.current
    if (drawn === null || !box || !laid) return setPlace(null)
    const neighbours = SIDES.flatMap((side) => says.map[side].tiles).flatMap(({ id }) => shapeInFrame(id) ?? [])
    setPlace(cornerFor(frameNow(), { width: laid.offsetWidth, height: laid.offsetHeight }, { shape: box, stands: [...boxesThatStand(document), ...inTheFrame(model)], neighbours }))
  }, [shape, says, drawn, model])
  const stands = place !== null
  useLayoutEffect(() => {
    useCardStands.setState({ stands })
    return () => useCardStands.setState({ stands: false })
  }, [stands])
  const placed = stands
  const lessMotion = useReducedMotion()
  const drawing = useDoc((s) => s.doc)
  useLayoutEffect(() => cardTellsTheWay(pageFlow, { shape, says, placed, lessMotion, drawing }), [shape, says, placed, lessMotion, drawing])
  useEffect(() => rowsAre(says), [says])
  // The pointer is on no card that is gone, and what its hand marked goes with it.
  useEffect(
    () => () => {
      pointerOn(false)
      handGoes()
    },
    [pointerOn],
  )
  const left = (): void => {
    pointerOn(false)
    handLeaves()
  }
  return (
    <div
      ref={card}
      data-card="shape"
      style={place ? { ...CARD, ...place, pointerEvents: 'auto' } : { ...CARD, ...NOT_PLACED }}
      onPointerEnter={() => pointerOn(true)}
      onPointerLeave={left}
      onPointerMove={(move) => handMoves(shape, move.currentTarget, move.nativeEvent)}
    >
      {drawn === null ? rows : rows.slice(0, drawn)}
      {drawn !== null && drawn < rows.length && <span style={KIND}>{CUT_SHORT}</span>}
    </div>
  )
}

/** What a screen reader is told of a card: its head. */
const spokenOf = ({ name, kind }: CardSays): string => (kind ? `${name}, ${kind}` : name)

export function ShapeCard() {
  const pointed = useUI((ui) => ui.hoveredNodeId)
  /** No mouse and no pen points: none has moved yet, or one left, pressed or typed since, or a finger came. */
  const [away, setAway] = useState(true)
  /** The turns of the wheel and the moves of the view so far: at each the rest begins anew. */
  const [moves, setMoves] = useState(0)
  const [rested, setRested] = useState<ID | null>(null)
  /** The shape that the reader went to by "Find", which lit it: it counts as pointed at while the stage lights it. */
  const [found, setFound] = useState<ID | null>(null)
  if (found !== null && pointed !== found) setFound(null)
  const [onCard, setOnCard] = useState(false)
  useLayoutEffect(() => {
    const goes = (): void => {
      setAway(true)
      setFound(null)
      setRested(null)
    }
    const moved = (): void => {
      setMoves((count) => count + 1)
      setRested(null)
    }
    const over = (pointer: PointerEvent): void => {
      if (pointer.buttons === 0) setAway(false)
    }
    return hearTheFrame(window, { over, away: goes, touch: goes, press: goes, key: (pressed) => void (typedIntoAField(pressed) || goes()), wheel: moved, shifted: goes, found: setFound })
  }, [])
  useEffect(() => {
    if (pointed === null || (away && pointed !== found)) return
    const rest = window.setTimeout(() => setRested(pointed), HOVER_DELAY)
    return () => window.clearTimeout(rest)
  }, [pointed, away, moves, found])
  // The pointer has left both the shape and its card: the card stays for the usual second, in which a hand reaches it.
  useEffect(() => {
    if (rested === null || pointed === rested || onCard) return
    const stay = window.setTimeout(() => setRested(null), USUAL_STAY_MS)
    return () => window.clearTimeout(stay)
  }, [rested, pointed, onCard])
  useEffect(() => {
    if (rested === null) return
    const stoodAt = placeWord(rested)
    return addAfterEffect(() => {
      if (placeWord(rested) === stoodAt) return
      setMoves((count) => count + 1)
      setRested(null)
    })
  }, [rested])
  const doc = useDoc((s) => s.doc)
  const says = useMemo(() => {
    const answered = rested !== null && roomForACard(frameNow()) ? cardSays(doc, rested) : undefined
    return answered && worthACard(answered) ? answered : undefined
  }, [doc, rested])
  if (!stageIsAReaders()) return null
  return (
    <div style={OVER_THE_STAGE}>
      {rested !== null && says && <CardOf key={rested} shape={rested} says={says} pointerOn={setOnCard} />}
      <div aria-live="polite" style={SPOKEN}>
        {says ? spokenOf(says) : ''}
      </div>
    </div>
  )
}
