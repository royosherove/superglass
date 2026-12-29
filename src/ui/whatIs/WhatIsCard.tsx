import { addAfterEffect } from '@react-three/fiber'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, RefObject } from 'react'
import { Vector3 } from 'three'
import { FIND_A_COMMAND } from '../../commands/defs/help'
import { getCommand, shortcutLabel } from '../../commands/registry'
import { useRun } from '../../factory'
import { explanationOf } from '../../model/explanation'
import { nodeBaseY } from '../../model/geometry'
import { connectorIn, shapeIn } from '../../model/neighbours'
import type { ID } from '../../model/types'
import { viewIsOut } from '../../peek/peeked'
import { sayCardStands } from '../../record/cardStanding'
import type { CardStands } from '../../record/takeCard'
import { bridge, worldToScreen } from '../../scene/bridge'
import { BADGE_HEIGHT_WITH_BAR } from '../../scene/factory/badgePaint'
import { BADGE_UNDER, DOT_REACH } from '../../scene/factory/badgeRules'
import { stageBars, textBoxes, textBoxesOf } from '../../scene/factory/stageText'
import { waitCardBox } from '../../scene/factory/waitSource'
import { modelKeeps, onModelInHand } from '../../scene/miniature/state'
import { DOT_SIDES } from '../../scene/interaction/dots'
import { placeDot } from '../../scene/interaction/view/dotPlacement'
import { useVisuals } from '../../scene/interaction/visuals'
import { nameOnStage } from '../../scene/nodes/labelLayout'
import { useDoc } from '../../store/docStore'
import type { FilmCardLaid } from '../../store/filmCardLaid'
import { usePartOnStage, withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { Boundary } from '../Boundary'
import { loadPictureMaker } from '../diagramPicture/usePicture'
import { DecisionLines } from '../decisions/CardDecisions'
import { CardWords } from '../explain/CardWords'
import { useCut } from '../explain/cut'
import { MORE } from '../explain/words'
import { screenBounds } from '../inspector/anchor'
import { TOOLBAR_GAP } from '../inspector/placement'
import type { Box } from '../kit/placement'
import { Portal } from '../kit/Portal'
import { useMergedRef } from '../kit/refs'
import { HOVER_DELAY } from '../kit/Tooltip'
import { useFloating } from '../kit/useFloating'
import { layerSignBox } from '../layerSign/box'
import { cardAppears } from '../settings/cardAppearsChoices'
import { sizesOf, USUAL } from '../settings/textSizeChoice'
import { LineSays } from '../lineCard/LineSays'
import { CLEAR_OF_NEXT, placeOrder } from '../lineCard/placeOrder'
import { offersBox } from '../suggest/box'
import { LineEnds } from '../neighbours/LineEnds'
import { NeighbourMap } from '../neighbours/NeighbourMap'
import { onBreakMark } from '../runWatch/follow'
import { StopRows } from '../runWatch/StopRows'
import { useDotsWordsOf } from '../../scene/interaction'
import { shapeName } from '../wrap/words'
import { WHAT_IS_OPEN } from './commands'
import { cornerOfOneCard } from './corner'
import { connectorName, factsNow, headOf } from './facts'
import { cardStands, handCameFrom, handsNow, letGoOfPointed, lookAgainUnderPointer, movedUnderPointer, onHands, restedElsewhere, restStillAhead } from './hands'
import { InsideRow } from './InsideRow'
import { aroundOnScreen, asBox, cardSizes, connectorOnScreen, drawnInFilm, inCornersOnScreen, leastOf, pointerInFilm, recordOnScreen, shapeOnScreen, stageOnScreen, widestInCorner } from './onStage'
import { openCard, useOpenCard } from './open'
import { OpenCard } from './OpenCard'
import { givenWay, standsStill, steadyPlace } from './place'
import type { FirstPlace, Nearness, PlaceOrder, Seen } from './place'
import { ProductSays } from './ProductSays'
import { PRESSED, stageButtons, wheelIsTheStages } from './stageButtons'
import { stateSaid } from './stateWords'
import { productOf, sameAt, showsPicture, whatIsFor } from './when'
import type { ConnectorAt, PictureFacts, ShapeAt, WhatIsAt, WhatIsItem } from './when'
import './whatIs.css'

/**
 * An answer to "what is the card wanted for" that hands out the same object for as long as it is for the same
 * item and hand, so that it can be told by identity.
 */
function steadily(ask: () => WhatIsAt | null): () => WhatIsAt | null {
  let last: WhatIsAt | null = null
  return () => {
    const now = ask()
    if (now === null || last === null || !sameAt(now, last)) last = now
    return last
  }
}

const wantedNow = steadily(() => whatIsFor(factsNow()))

/**
 * What the card would be wanted for if none were kept: the item the pointer has come onto while the card of the
 * shape it left is kept (./hands.ts). Its rest counts from that moment: a person who
 * goes from shape to shape along a row waits no longer for the second card than for the first, however long
 * the first is kept. A hand on its way to the kept card does not rest on what it crosses, nor on what lies
 * under a pause on that way, before the kept card's own time is over
 * (`restStillAhead` of ./hands.ts).
 */
const nextNow = steadily(() => whatIsFor({ ...factsNow(), keptAt: null }))

function onFacts(listener: () => void): () => void {
  // The hands first: they hear the store too (the pointer leaves a shape for its card), and what they make of a
  // change is read together with it. Asked after them, the listener never sees the store's half of a change.
  const stops = [onHands(listener), useUI.subscribe(listener), useDoc.subscribe(listener), useOpenCard.subscribe(listener), onBreakMark(listener), onModelInHand(listener)]
  return () => {
    for (const stop of stops) stop()
  }
}

/** No part of a rest is still ahead when its time is over: it counts from the moment its item was asked for. */
const NONE_AHEAD = (): number => 0

/**
 * What is `asked`, once it has been asked for as long as a tooltip of the kit waits. `askNow` says what is asked
 * at this moment. `stillAhead` says, when that time is over, how much longer the rest is: it is waited for and
 * asked again, a rest later at the latest (what made it longer may have ended meanwhile, and may have no end by
 * the clock).
 */
function useRested(asked: WhatIsAt | null, askNow: () => WhatIsAt | null, stillAhead: () => number = NONE_AHEAD): WhatIsAt | null {
  const [rested, setRested] = useState<WhatIsAt | null>(null)
  useEffect(() => {
    if (asked === null) return
    let timer: number
    const over = (): void => {
      const ahead = stillAhead()
      if (ahead > 0) timer = window.setTimeout(over, Math.min(ahead, HOVER_DELAY))
      // Asked once more when the rest is over: where the keyboard is on the page is no fact of a store.
      else setRested(askNow() === asked ? asked : null)
    }
    timer = window.setTimeout(over, HOVER_DELAY)
    return () => {
      window.clearTimeout(timer)
      setRested(null)
    }
  }, [asked, askNow, stillAhead])
  return rested === asked ? rested : null
}

/**
 * `wanted`, where the pointer has rested on its item while another card was kept (`next`): the rest done there is
 * the card's own from then on, for as long as it is wanted for that item. The card's own
 * rest begins anew as the kept card gives way, and `next` says nothing of an item the pointer has left: a hand
 * that went for the card before that second rest was over lost it on the way.
 */
function useRestedAsNext(wanted: WhatIsAt | null, next: WhatIsAt | null): WhatIsAt | null {
  const [counted, setCounted] = useState<WhatIsAt | null>(null)
  const restedNow = wanted && next && sameAt(wanted, next) ? wanted : null
  // Told by identity: `wanted` is the same object for as long as it is for the same item and hand (`steadily`).
  if (restedNow && restedNow !== counted) setCounted(restedNow)
  return restedNow ?? (counted === wanted ? wanted : null)
}

/** The stage where there is none. */
const NO_ROOM: Box = { left: 0, top: 0, width: 0, height: 0 }

/** Where the pointer is, as a box of no size. */
const pointerNow = (): Box => ({ left: bridge.pointer.clientX, top: bridge.pointer.clientY, width: 0, height: 0 })

/**
 * The room of the name that lies under a shape (`nameOnStage`), on the screen: where the scene draws that name at
 * any zoom. Null for a shape whose name is elsewhere (on its face, in its corner) or that has none.
 */
function nameUnderOnScreen(id: ID): Box | null {
  const doc = withShapesOnStage(useDoc.getState().doc)
  const node = shapeIn(doc.nodes, id)
  const name = node ? nameOnStage(node) : null
  if (!node || !name) return null
  const y = nodeBaseY(doc, node)
  return asBox(screenBounds(name.corners.map((corner) => ({ x: corner.x, y, z: corner.z })), worldToScreen))
}

const dotAt = new Vector3()

/**
 * The four connection dots of a shape as boxes of the screen, each as far as a dot reaches, where the scene puts
 * them for this camera (`placeDot`). A shape that shows none (a locked one) is asked all the same: the card
 * loses nothing by keeping off where they would be.
 */
function dotsOnScreen(id: ID): Box[] {
  const root = bridge.root
  const doc = withShapesOnStage(useDoc.getState().doc)
  const node = shapeIn(doc.nodes, id)
  if (!root || !node) return []
  return DOT_SIDES.flatMap((side) => {
    placeDot(doc, node, side, root.camera, root.size, dotAt)
    const seen = worldToScreen(dotAt)
    return seen && !seen.behind ? [{ left: seen.x - DOT_REACH, top: seen.y - DOT_REACH, width: 2 * DOT_REACH, height: 2 * DOT_REACH }] : []
  })
}

/** How near to a shape the scene and the page put what is its own: ./place.ts takes it for the shape's by that. */
const NEAR: Nearness = {
  line: BADGE_UNDER,
  // A line hangs that far under the lowest of its shape, its name and its dots, and is a badge with a bar high at the most.
  row: BADGE_UNDER + BADGE_HEIGHT_WITH_BAR,
  // The toolbar stands on a whole pixel: one more than its own distance.
  bar: TOOLBAR_GAP + 1,
}

/** What a shape shows of its own on the screen; nothing for a card that is for no shape (a connector's). */
function ownOnScreen(node: ID | null): Pick<Seen, 'shape' | 'nameUnder' | 'dots'> {
  return node === null ? { shape: null, nameUnder: null, dots: [] } : { shape: shapeOnScreen(node), nameUnder: nameUnderOnScreen(node), dots: dotsOnScreen(node) }
}

/** A card that keeps off no shape but its own. */
const NO_SHAPES: readonly ID[] = []

/**
 * What the scene and the page show of a shape and around it at this moment, in pixels of the window: what
 * `steadyPlace` chooses the card's place among. `pointer`: where the pointer rests, for the pointer's card;
 * null for a walk's. `keptOff`: the shapes the card never lies on while another place is whole on the stage:
 * the two a connector joins, for a connector's card. `by`: the hand that brought the card: the pointer's card
 * keeps off the small 3D model that stands beside a shape; the keys take every model away, and their card asks
 * for none. `inCorner`: the card stands in a corner of the stage, where the view cube and the cards of the page
 * that stand in a corner are bars to it too. Null where there is no stage.
 */
function seenNow(node: ID | null, pointer: Box | null, keptOff: readonly ID[], by: WhatIsAt['by'], inCorner: boolean): Seen | null {
  const stage = stageOnScreen()
  if (!stage) return null
  const onWindow = (box: { x: number; y: number; width: number; height: number }): Box => ({ left: stage.left + box.x, top: stage.top + box.y, width: box.width, height: box.height })
  // By its own word the layer's sign is no bar of the stage, so `stageBars` does not hold it: the card keeps off its words as off a bar.
  const sign = layerSignBox()
  // Nor are the offers beside a new shape (ui/suggest/Offers.tsx): the card gives way to them, they never to the card.
  const offers = offersBox()
  // Nor is the card of a wait, which the scene draws: this card comes beside it and never lies on it (a hover shows everything its item has).
  const wait = waitCardBox()
  // The card of the piece of work under the pointer stands over that work (src/scene/factory/RunItems.tsx, which
  // says no box of it): for the pointer's card the room over the pointer is that card's.
  const work = pointer && useVisuals.getState().onWork ? { ...stage, height: Math.max(0, pointer.top - stage.top) } : null
  const own = ownOnScreen(node)
  // A connector's card says what its two shapes are joined by: it lies on neither, so that a hand that goes on along the line to its shape comes onto the shape and gets the shape's own card.
  const ends = keptOff.map(shapeOnScreen).filter((box) => box !== null)
  return {
    stage,
    ...own,
    // In front of a room a shape is large: the card never lies on what it explains.
    shapeKeptFree: useUI.getState().presenting ? own.shape : null,
    names: textBoxesOf('hand').map(onWindow),
    lines: textBoxesOf('badges').map(onWindow),
    texts: textBoxes().map(onWindow),
    bars: [...stageBars().map(onWindow), ...(wait ? [onWindow(wait)] : []), ...(work ? [work] : []), ...(sign ? [sign] : []), ...(offers ? [offers] : []), ...ends, ...recordOnScreen(), ...(inCorner ? inCornersOnScreen(stage) : [])],
    model: by === 'pointer' ? modelKeeps().map(onWindow) : [],
  }
}

/**
 * The same for the card that a recording shows: the shape and what is its own, the ends of a connector, and of all
 * else what the recording draws (`drawnInFilm`). Nothing is asked of the page or of what the person at it has in
 * hand. While the view may be out at a neighbour the shape is somewhere else than where the card came for it: a card
 * that is first drawn then, after a pull of the track, stands by where the pointer rested as it came.
 */
function seenInFilm(node: ID | null, keptOff: readonly ID[], laid: FilmCardLaid): Seen | null {
  const stage = stageOnScreen()
  if (!stage) return null
  const ends = keptOff.map(shapeOnScreen).filter((box) => box !== null)
  return { stage, ...ownOnScreen(laid.viewMayBeOut ? null : node), shapeKeptFree: null, names: [], lines: [], texts: [], bars: [...ends, ...drawnInFilm(stage, laid)], model: [] }
}

/** The item whose card the pointer has gone onto (./hands.ts). */
const keptNow = (): WhatIsItem | null => handsNow().keptAt

/** Has the scene look again where the pointer rests after every frame in which what is `watched` has moved on the screen. */
function useLooksAgainWhenMoved(watched: ID | null, onScreen: (id: ID) => Box | null): void {
  // A layout effect: where the shape stood is read before the next frame is drawn, so no move is missed.
  useLayoutEffect(() => {
    if (watched === null) return
    let stood = onScreen(watched)
    return addAfterEffect(() => {
      // While the small map has the view out the card stays and what it remembered stands: home is where the shape stood.
      if (viewIsOut()) return
      const stands = onScreen(watched)
      if (standsStill(stood, stands)) return
      stood = stands
      movedUnderPointer()
    })
  }, [watched, onScreen])
}

/**
 * Has the scene look again where the pointer rests (`lookAgainUnderPointer`, ./hands.ts) whenever what it said
 * of the pointer may be old: when the pointer's card becomes wanted, and after every frame in which the shape
 * the scene says the pointer is on has moved on the screen, whether its card is wanted or not (the card of a
 * wait may speak for it meanwhile). The scene's word of a shape is doubted in both interfaces, as a shape has
 * its card in both; its word of a connector in AI factory alone, where every connector has a card; and never
 * while a picture or a clip is made: every picture is what it is without the card. The item of a card
 * the pointer has gone onto is watched in both interfaces: that card goes when its item moves away from it.
 * A connector the pointer is on is doubted as a shape is: it has moved when the two shapes it joins have.
 */
function useSceneLooksAgain(wanted: WhatIsAt | null): void {
  useEffect(() => {
    if (wanted?.by === 'pointer') lookAgainUnderPointer()
  }, [wanted])
  const kept = useSyncExternalStore(onHands, keptNow)
  const pointed = useUI((s) => (s.exporting ? null : s.hoveredNodeId))
  useLooksAgainWhenMoved(kept && 'node' in kept ? kept.node : pointed, shapeOnScreen)
  const connector = useUI((s) => (s.appMode === 'factory' && !s.exporting && s.hoveredNodeId === null ? s.hoveredEdgeId : null))
  useLooksAgainWhenMoved(kept && 'connector' in kept ? kept.connector : connector, connectorOnScreen)
}

/** The kit puts the card's top left corner at the point it is given, and keeps it whole in the window. */
const AT_THE_SPOT = { side: 'bottom', align: 'start', gap: 0, margin: 0 } as const

/**
 * Whether the card draws something to press (`PRESSED` of ./stageButtons.ts). Asked of the page itself, once the
 * card is on it and whenever its parts change, so that a part that comes later needs no line here.
 */
function usePressable(card: RefObject<HTMLElement | null>): boolean {
  const onParts = useCallback(
    (listener: () => void) => {
      if (!card.current) return () => {}
      const parts = new MutationObserver(listener)
      parts.observe(card.current, { childList: true, subtree: true })
      return () => parts.disconnect()
    },
    [card],
  )
  return useSyncExternalStore(onParts, () => card.current?.querySelector(PRESSED) != null)
}

/**
 * What makes a card one a person can go into, where it draws something to press (`usePressable`): it takes the
 * pointer, whole, so that the pointer may go onto it and press what it draws (./hands.ts); and a press on its
 * plate, on nothing that is pressed, and a turn of the wheel are the stage's, passed on at that point
 * (./stageButtons.ts): the card never takes a click from the drawing under it. A card with nothing to press is
 * a tooltip that lets the pointer through: what lies under it is what is pointed at. `item`: what the card is
 * for, the same object for as long as the card stands; `name`: what it is called. A card that is `away`
 * (`useCardPlace`) is none to go into: it is not said to the hands, and no card is kept; nor is the card that a
 * recording shows (`filmed`), which takes no pointer and no key and is said to no screen reader. Answers what the
 * card's element wears.
 */
function useGoneInto(card: RefObject<HTMLElement | null>, item: WhatIsItem, name: string, away: boolean, filmed: FilmCardLaid | undefined) {
  const pressable = usePressable(card) && !away && !filmed
  useEffect(() => (pressable && card.current ? cardStands(item, card.current) : undefined), [pressable, item, card])
  useEffect(() => (pressable && card.current ? wheelIsTheStages(card.current) : undefined), [pressable, card])
  const [buttons] = useState(() => stageButtons(letGoOfPointed, 'stage'))
  if (filmed) return { inert: true, 'aria-hidden': true, 'data-filmed': filmed.seen ? 'seen' : 'unseen', 'data-theme': filmed.theme } as const
  return pressable ? { role: 'group', 'aria-label': `What ${name} is`, 'data-pressable': '', ...buttons } : { role: 'tooltip' }
}

/** This card says that it stands, and how, for a recording that notes it; nothing while it does not stand (`stands` is null). */
function useSaysItStands(item: WhatIsItem, stands: CardStands | null): void {
  useEffect(() => {
    if (stands === null) return
    return sayCardStands('node' in item ? { kind: 'shape', id: item.node, stands } : { kind: 'connector', id: item.connector, stands })
  }, [item, stands])
}

/** The sizes of the letters of the card that a recording shows, for its sheet to read: the usual ones, whatever size the person at the page has chosen for the words of their window. */
const FILMED_LETTERS = Object.fromEntries(Object.entries(sizesOf(USUAL.step)).map(([name, px]) => [`--text-${name}`, `${px}px`])) as CSSProperties

/** The place of one card for as long as it shows (`steadyPlace`), and how it stands there: where no corner has room for a card that is to stand in one, it stands beside its item. */
function placeOfOneCard(inCorner: boolean) {
  const corner = cornerOfOneCard()
  let cornered = false
  const first: FirstPlace = (...asked) => {
    const place = corner(...asked)
    cornered = place !== null
    return place
  }
  return { placeOf: steadyPlace(NEAR, inCorner ? first : undefined), howItStands: (): CardStands => (cornered ? 'corner' : 'beside') }
}

/**
 * The place of a `card` among what is seen. For a person who has the card in the nearest corner (the ONE place
 * that asks: src/ui/settings/cardAppearsChoices.ts, as the card comes) it is the corner of the stage nearest to
 * its item (./corner.ts), and the card is no wider than the stage; where no corner has room, and for a person
 * who chose "Beside the shape": beside the pointer where it rested as the card came, else at the
 * shape. `node`: the shape the card is for; null for a connector's card, which is for no shape and keeps off
 * `keptOff`, the two shapes it joins, and may hand in an `order` of its four places beside the pointer (./place.ts:
 * the fixed order where it hands none) and how far `from` the pointer they stand (every card's distance where it
 * hands none). `by`: the hand that brought the card. Answers with it the pixels the card was `lowered` to in
 * height where it found no free place; null where it never was. And whether the card is `away`: it has no place
 * clear of the small 3D model that stands beside a shape (./place.ts). Such a card stays on the page, where it is
 * measured for the place it takes when the model has gone, and nothing of it is there: it is not painted, takes
 * no pointer and is said to no screen reader. And how the card `stands` at its place; null where it has none.
 * The card that a recording shows (`filmed`) stands as the recording says, by the pointer of the recording.
 */
function useCardPlace(card: RefObject<HTMLDivElement | null>, by: WhatIsAt['by'], besidePointer: boolean, node: ID | null, filmed: FilmCardLaid | undefined, keptOff: readonly ID[] = NO_SHAPES, order?: PlaceOrder, from?: number) {
  // Where the pointer rested as the card came: a hand that moves on over the same shape does not take the card along.
  const [pointer] = useState(() => (filmed ? pointerInFilm(stageOnScreen() ?? NO_ROOM, filmed) : pointerNow()))
  const [inCorner] = useState(() => (filmed ? filmed.stands : cardAppears()) === 'corner')
  // This card's place: chosen as it comes and kept while what it stands at stands still on the screen (./place.ts).
  const [{ placeOf, howItStands }] = useState(() => placeOfOneCard(inCorner))
  // A card with no free place gives way in height, and keeps what it gave way to for as long as it shows.
  const [lowered, setLowered] = useState<number | null>(null)
  const [away, setAway] = useState(false)
  const [how, setHow] = useState<CardStands | null>(null)
  const spot = (): Box | null => {
    const shown = card.current
    const seen = shown && (filmed ? seenInFilm(node, keptOff, filmed) : seenNow(node, besidePointer ? pointer : null, keptOff, by, inCorner))
    const stands = shown && seen && placeOf(besidePointer ? pointer : null, { width: shown.offsetWidth, height: shown.offsetHeight }, seen, order, from)
    // Set only where it changes, as the height below: the model alone leaves a card that is on the page no place.
    const none = Boolean(seen && !stands && seen.model.length > 0)
    if (none !== away) setAway(none)
    const standsNow = stands ? howItStands() : null
    if (shown && standsNow !== how) setHow(standsNow)
    if (!shown || !stands) return null
    if (stands.freeUpTo !== undefined) {
      // Set only where it changes: the place is asked for after every frame the scene draws.
      const to = givenWay(lowered, shown.offsetHeight, stands.freeUpTo, leastOf(shown))
      if (to !== lowered) setLowered(to)
    }
    return { left: stands.left, top: stands.top, width: 0, height: 0 }
  }
  const { ref: placed, style, update } = useFloating<HTMLDivElement>(true, spot, AT_THE_SPOT)
  const ref = useMergedRef(card, placed)
  // The camera moves the drawing under a card (the view slides to a shape that was walked to, a story's camera
  // turns): the place is asked for after every frame the scene draws. A walk's card follows its shape; the
  // pointer's keeps its place, and goes once the scene no longer finds its shape there (`useSceneLooksAgain`).
  // While the small map has the view out no place is asked for: the card is pinned under the hand.
  useEffect(() => addAfterEffect(() => void (viewIsOut() || update())), [update])
  const sized = { ...style, ...(inCorner && widestInCorner(stageOnScreen())), ...(filmed && FILMED_LETTERS) }
  return { ref, style: away ? { ...sized, visibility: 'hidden' as const } : sized, lowered, away, stands: how }
}

/**
 * The words of a person's own about an item that shows an explanation (an explanation written for an item
 * comes up beside it while the pointer rests on the item). What can be pressed in them
 * is pressed (src/ui/explain/CardWords.tsx): a link opens a new tab, a picture is shown large; a card that
 * draws one takes the pointer (`usePressable`), and words with nothing to press still let the pointer through.
 * In the card that a recording shows (`filmed`), where nobody can press, three dots say that the words are cut.
 */
function Words({ shows, item, by, filmed }: { shows: ID | undefined; item: WhatIsItem; by: WhatIsAt['by']; filmed: boolean }) {
  const explanation = useDoc((s) => explanationOf(s.doc, shows))
  const { box, cut } = useCut()
  if (!explanation) return null
  return (
    <>
      <CardWords blocks={explanation.blocks} box={box} cut={cut} />
      {cut && (filmed ? <span className="whatis__more">…</span> : <More item={item} by={by} />)}
    </>
  )
}

/**
 * "More", under words that are cut: the way to the card that is open, where the words are whole and scroll
 * (./OpenCard.tsx). The pointer's card has a button; a card that keys brought says the keys' way, since a move
 * of the pointer toward a button would take that card away (./hands.ts).
 */
function More({ item, by }: { item: WhatIsItem; by: WhatIsAt['by'] }) {
  if (by === 'pointer') {
    return (
      <button type="button" className="whatis__more" onClick={() => openCard(item, 'pointer')}>
        {MORE}
      </button>
    )
  }
  const listKey = shortcutLabel(FIND_A_COMMAND)
  return (
    <span className="whatis__more">
      {MORE}: “{getCommand(WHAT_IS_OPEN)?.title}” in “{getCommand(FIND_A_COMMAND)?.title}” {listKey && <kbd className="whatis__key">{listKey}</kbd>}
    </span>
  )
}

/**
 * The card of a connector (a pointer that rests on a line is shown the line and the shapes it joins, as a
 * shape's card shows a shape): what the connector is called; in AI factory
 * what it is, when it is taken and what its tags say (`LineSays`); a person's own words where it shows an
 * explanation; and last, in AI factory, the two shapes it joins, each a tile to press (`LineEnds`). In Basic a
 * connector has a card only where it shows an explanation: its name and the words. It stands where every card
 * stands (`useCardPlace`); where that is beside the pointer, in
 * AI factory never on the two shapes it joins while another of its places is whole on the stage
 * (a hand that goes on along the line comes onto the shape, not into this card; Basic's card stands
 * where it stood). Of its four places it takes, in AI factory, the one that lies on the fewest of those two
 * shapes, among equals the one on the side the hand came from
 * (src/ui/lineCard/placeOrder.ts), reckoned from what the stage shows as the place is chosen; and there it stands
 * further from the pointer than a shape's card, so that nothing a hand could press next lies under it
 * (`CLEAR_OF_NEXT`; a hand that goes for the card keeps it on the longer way: ./hands.ts). With something to
 * press, which every connector's card has in AI factory, it is a card a person can go into, as a shape's is
 * (`useGoneInto`).
 */
function ConnectorCard({ at, filmed }: { at: ConnectorAt; filmed?: FilmCardLaid }) {
  const edge = useDoc((s) => connectorIn(s.doc.edges, at.connector))
  const name = usePartOnStage((drawn) => (edge ? connectorName(drawn, edge) : ''))
  const presenting = useUI((s) => s.presenting)
  const card = useRef<HTMLDivElement | null>(null)
  const source = edge?.source.nodeId
  const target = edge?.target.nodeId
  // Basic's card of an explained connector stands where it always stood: the argument is for the card with two tiles to press.
  const factory = useUI((s) => s.appMode === 'factory')
  const ends = useMemo(() => (factory ? [source, target].filter((id) => id !== undefined) : NO_SHAPES), [factory, source, target])
  const order = useMemo<PlaceOrder | undefined>(
    () => (factory ? (pointer, places) => placeOrder(places, { x: pointer.left, y: pointer.top }, handCameFrom(), aroundOnScreen(ends)) : undefined),
    [factory, ends],
  )
  const { ref, style, lowered, away, stands } = useCardPlace(card, at.by, true, null, filmed, ends, order, factory ? CLEAR_OF_NEXT : undefined)
  const item = useMemo(() => ({ connector: at.connector }), [at.connector])
  const goneInto = useGoneInto(card, item, name, away, filmed)
  useSaysItStands(item, edge && !filmed ? stands : null)
  if (!edge) return null
  return (
    <Portal>
      <div ref={ref} className="whatis" data-by={at.by} data-audience={presenting ? '' : undefined} style={{ ...style, ...cardSizes(presenting, lowered) }} {...goneInto}>
        <strong className="whatis__name">{name}</strong>
        <LineSays connector={at.connector} />
        <Words shows={edge.explainedBy} item={item} by={at.by} filmed={filmed !== undefined} />
        <DecisionLines item={item} />
        <LineEnds connector={at.connector} by={at.by} />
      </div>
    </Portal>
  )
}

/** What `showsPicture` asks beside the hand, as it stands now: the card follows in the render in which one changes. */
function usePictureFacts(): PictureFacts {
  const viewMode = useUI((s) => s.viewMode)
  const presenting = useUI((s) => s.presenting)
  const runPlays = useRun((s) => s.playing)
  return useMemo(() => ({ viewMode, presenting, runPlays }), [viewMode, presenting, runPlays])
}

function Card({ at, filmed }: { at: ShapeAt; filmed?: FilmCardLaid }) {
  const shape = usePartOnStage((drawn) => shapeIn(drawn.nodes, at.node))
  const picture = showsPicture(at.by, usePictureFacts())
  const presenting = useUI((s) => s.presenting)
  const card = useRef<HTMLDivElement | null>(null)
  // Where the card of a wait speaks, that card stands over the shape and this one at the shape, under it.
  const { ref, style, lowered, away, stands } = useCardPlace(card, at.by, at.by === 'pointer' && !at.underWait, at.node, filmed)
  const item = useMemo(() => ({ node: at.node }), [at.node])
  const goneInto = useGoneInto(card, item, shape ? shapeName(shape) : '', away, filmed)
  useSaysItStands(item, shape && !filmed ? stands : null)
  const dots = useDotsWordsOf(at.node)
  if (!shape) return null
  const head = headOf(shape)
  const product = productOf(shape)
  const state = stateSaid(shape)
  return (
    <Portal>
      <div ref={ref} className="whatis" data-by={at.by} data-audience={presenting ? '' : undefined} style={{ ...style, ...cardSizes(presenting, lowered) }} {...goneInto}>
        <StopRows node={at.node} />
        {/* The card of a wait says what the shape is: its name, its kind and the kind's sentence are said once. */}
        {!at.underWait && <strong className="whatis__name">{head.name}</strong>}
        {!at.underWait && head.kind !== '' && <span className="whatis__kind">{head.kind}</span>}
        {product ? <ProductSays product={product} /> : !at.underWait && head.sentence !== '' && <span className="whatis__sentence">{head.sentence}</span>}
        {state !== '' && <span className="whatis__state">{state}</span>}
        <Words shows={shape.explainedBy} item={item} by={at.by} filmed={filmed !== undefined} />
        <DecisionLines item={item} />
        <InsideRow shape={shape} by={at.by} picture={picture} />
        <NeighbourMap shape={shape} by={at.by} folded={at.underWait === true} most={lowered ?? undefined} lit={filmed?.neighbour} />
        {/* A hand is told what to do with a dot; who watches a recording has none. */}
        {dots !== null && !filmed && <span className="whatis__dots">{dots}</span>}
      </div>
    </Portal>
  )
}

/** The card that a recording shows (`filmCard` of the store): the card of a hand that rested there. Another card of the same item is another one, with a place of its own. */
function FilmedCard({ laid }: { laid: FilmCardLaid }) {
  const { item } = laid
  return 'node' in item ? <Card at={{ node: item.node, by: 'pointer' }} filmed={laid} /> : <ConnectorCard at={{ connector: item.connector, by: 'pointer' }} filmed={laid} />
}

/**
 * The card that says what a shape is (for showing a drawing to an audience, where somebody points
 * and asks "what is that?"). In both interfaces, in every view: where the pointer has rested on a shape for as long
 * as a tooltip waits, a small card says the shape's name, the name of its kind and the one sentence about it
 * (`headOf` of ./facts.ts: a plain box or ellipse says its name alone);
 * a person who walks the shapes by keys (Tab, Alt with an arrow) gets the same card for the shape they
 * arrived at. It stands in the corner of the stage nearest to its shape, or beside the shape for a person who
 * chose that in Settings (`useCardPlace`). While someone presents it is as large as a caption. A shape that is a named product says, in the
 * place of that sentence, what the product is in two sentences and links to its maker's page
 * (./ProductSays.tsx). A shape that has a state says it on a line of its own under that
 * (`stateSaid` of ./stateWords.ts), and the open card says it too. A shape that holds a diagram inside shows a
 * row for it in its card, with a small picture
 * of it where `showsPicture` says so (./when.ts), and a click on that row goes inside (./InsideRow.tsx). A shape
 * that shows an explanation says the person's own words under
 * what it is, on a text, a sticky note and a picture too; a connector has a card of its own
 * (`ConnectorCard`): in AI factory every connector, in Basic one that shows an explanation. `whatIsFor` (./when.ts) says when and for which item; ./hands.ts
 * what the hands did last, what follows when the drawing moves under a pointer at rest, and how the pointer goes
 * onto a card; ./place.ts where the card stands.
 *
 * It says a shape as the stage draws it at that moment (src/store/shapeOnStage.ts): with a phase shown, and at a
 * step of a told story, its name, its kind and its state are the ones on the stage, and they follow while the card
 * stands. What a person writes from the card goes to the drawing itself.
 *
 * It is of the page and not of the scene, so it is in no picture and no clip. The video of a recording lays the card
 * that stood while it was made (`filmCard`): it stands here unseen, by what the recording says alone, and the video
 * holds a photograph of it (src/export/cardPhoto.ts). It never takes the keyboard, and
 * it takes the pointer only where it has something to press: a card of words alone lets the pointer through,
 * and a press on the plate of a card that takes it is the stage's all the same (./stageButtons.ts). It
 * is no bar of the stage: the free part of the stage, and so the camera, are what they are without it. THE
 * CARD THAT IS OPEN (./OpenCard.tsx: "What is this shape?" by keys, "More" by the pointer) is the one that
 * holds the keyboard; while it is open no other card comes.
 */
export function WhatIsCard() {
  const wanted = useSyncExternalStore(onFacts, wantedNow)
  useSceneLooksAgain(wanted)
  // The maker of the small picture is asked for as the pointer enters a shape with a diagram inside: it is there
  // before the rest is over. A card that will show no picture asks for none.
  const pictureFacts = usePictureFacts()
  useEffect(() => {
    if (wanted && 'node' in wanted && showsPicture(wanted.by, pictureFacts) && factsNow().holdsDiagram(wanted.node)) loadPictureMaker().catch(() => {})
  }, [wanted, pictureFacts])
  const rested = useRested(wanted, wantedNow)
  const next = useRested(useSyncExternalStore(onFacts, nextNow), nextNow, restStillAhead)
  // A card that is kept gives way to the item the pointer has rested on.
  useEffect(() => {
    if (wanted && next && !sameAt(wanted, next)) restedElsewhere()
  }, [wanted, next])
  // The item the pointer came onto while another card was kept has rested since that moment (`nextNow`).
  const restedAsNext = useRestedAsNext(wanted, next)
  const at = rested ?? restedAsNext
  const laid = useUI((s) => s.filmCard)
  return (
    <Boundary name="What a shape is">
      {laid && <FilmedCard key={`film:${laid.came}`} laid={laid} />}
      {at && !laid && ('node' in at ? <Card key={`${at.by}:${at.node}`} at={at} /> : <ConnectorCard key={`connector:${at.connector}`} at={at} />)}
      <OpenCard />
    </Boundary>
  )
}
