import { ArrowLeft, EyeOff, Lock } from 'lucide-react'
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FocusEvent, MouseEvent, ReactNode, RefObject } from 'react'
import { FIND_A_COMMAND } from '../../commands/defs/help'
import { getCommand, liveChord } from '../../commands/registry'
import type { FlowWay } from '../../hoverFlow/rule'
import { backgroundOf } from '../../model/backgroundOf'
import { isInsideSubDiagram, openDiagramName } from '../../model/diagrams'
import { explanationOf } from '../../model/explanation'
import { layerById } from '../../model/layers'
import { neighboursOf, shapeIn } from '../../model/neighbours'
import type { ArchDocument, ArrowHead, EdgeStyle, ID, NodeItem } from '../../model/types'
import { viewIsOut } from '../../peek/peeked'
import { useDoc } from '../../store/docStore'
import { usePartOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { keptFromHand } from '../connectTo/reach'
import type { Obstacle } from '../connectTo/words'
import { goOutside, nothingGoes } from '../inside/goOutside'
import { pressOf } from '../inside/outsideDoor'
import { shapeThere } from '../inside/shapeThere'
import { diagramInside } from '../inspector/diagramLinks'
import { ShapePicture } from '../inspector/pictures'
import { Kbd, Tooltip } from '../kit'
import { tabbables } from '../kit/focus'
import { WHAT_IS_OPEN } from '../whatIs/commands'
import { mostOfStage } from '../whatIs/onStage'
import { openCard } from '../whatIs/open'
import type { WhatIsAt, WhatIsItem } from '../whatIs/when'
import { shapeName } from '../wrap/words'
import { fromOutsideNow } from './doorway'
import { useDrawnForShape } from './drawnFor'
import { hasMap } from './hasMap'
import { backFrom, cameraRests, cardStands, hop, hopBack, onStageResized, shapeRests } from './hop'
import type { Pressed } from './hop'
import { besideTheMap, folds, listed, nextFit, notShown, notShownAmong, offStage, rowsFor, rowsWorthTrying, SIDES, sidesOf } from './map'
import type { Beside, Fit, Measured, Side, Tile } from './map'
import { diagramAbove, outsideRows, outsideShown } from './outside'
import type { OutsideRow } from './outside'
import { OutsideTile } from './OutsideTile'
import { PeekSays } from './PeekSays'
import { lineSays } from './says'
import type { Said } from './says'
import { pressEveryTime, pressOnce, useNoSecondPress } from './secondPress'
import { wouldShow } from './shows'
import { BACK_KEY, useArrival, useTrailNow } from './trail'
import { useHoverFlow } from './useHoverFlow'
import { usePeek } from './usePeek'
import { wayOfMore, wayOfTile } from './ways'
import { backWords, barredLabel, foldWords, KEYS_WAY, MAP_LABEL, moreWords, outsideAllLabel, outsideHead, sideHead, tileLabel, whereWords } from './words'
import './neighbours.css'

/** The map on a card that comes to a hand: it lists what that card has room for. */
interface OnCard {
  open?: false
  /** The card stands under a wait's card: the map is its one line. */
  folded?: boolean
  /** How high this card may be, in pixels of the window, where that is less than a card may be on this stage (`mostOfStage`). */
  most?: number
  /** The neighbour whose tile is lit as under a hand: in the card that a recording shows, the one that was pointed at. */
  lit?: ID | null
}

/** The map in the card that is open: every neighbour is listed, and the map's own box scrolls. */
interface InOpenCard {
  open: true
}

export type NeighbourMapProps = {
  /** The shape the card is for. */
  shape: NodeItem
  /** The hand that brought the card: a pointer presses a tile, keys read the map and are told their way to it. */
  by: WhatIsAt['by']
} & (OnCard | InOpenCard)

/** What a part of the map wears besides its class: how the sheet tells one state from another, and on a tile the neighbour it is for (`data-shape`: the keyboard's first way out is found by it). */
type Wears = { className: string; style?: CSSProperties; 'data-not-shown'?: ''; 'data-layer'?: ''; 'data-lit'?: ''; 'data-shape'?: ID; 'data-side'?: Side }

/**
 * A part of the map that is ONE button where a press does something, and plain where it does none (on a card
 * that keys brought; in front of a room, a neighbour that is not shown). `label`: what it is called for a
 * screen reader, where that is more than its words.
 */
function Part({ press, label, children, ...wears }: Wears & { press: (() => void) | null; label?: string; children: ReactNode }) {
  if (press === null) {
    return (
      <span role={label === undefined ? undefined : 'group'} aria-label={label} {...wears}>
        {children}
      </span>
    )
  }
  return (
    <button type="button" aria-label={label} onClick={pressOnce(press)} {...wears}>
      {children}
    </button>
  )
}

/** A head a person drew at one end of a connector, in the stroke's box: 12 wide and 8 high, the line through its middle. */
function Head({ head, at }: { head: ArrowHead; at: 'start' | 'end' }) {
  const x = (fromItsEnd: number): number => (at === 'start' ? fromItsEnd : 12 - fromItsEnd)
  if (head === 'arrow') return <path d={`M${x(0)} 4L${x(4)} 1.5V6.5Z`} />
  if (head === 'dot') return <circle cx={x(2)} cy={4} r={1.75} />
  if (head === 'bar') return <path d={`M${x(0.5)} 1V7`} />
  return null
}

/**
 * The stroke between a tile and the rule of its side, as its first connector is `drawn`: its colour (the page's
 * quiet ink where the connector's is automatic), its dashes, and the heads it has at the end where it has them.
 * A connector starts on the left and ends on the right on both sides of the map. A plain stroke for a row that
 * stands for several. `way`: which way its connectors carry, for the sheet that marks it (./flow.css).
 */
export function Stroke({ drawn, way }: { drawn?: EdgeStyle; way?: FlowWay | null }) {
  return (
    <svg className="neighbours__stroke" viewBox="0 0 12 8" aria-hidden="true" focusable="false" data-dash={drawn?.dash} data-way={way ?? undefined} style={drawn && drawn.color !== 'auto' ? { color: drawn.color } : undefined}>
      <path className="neighbours__line" d="M0 4H12" />
      {drawn && <Head head={drawn.arrowStart} at="start" />}
      {drawn && <Head head={drawn.arrowEnd} at="end" />}
    </svg>
  )
}

/** What a tile's line says, each thing in its tone. */
function Says({ said }: { said: readonly Said[] }) {
  if (said.length === 0) return null
  return (
    <span className="neighbours__says">
      {said.map((thing, at) => (
        <Fragment key={at}>
          {at > 0 && ' · '}
          <span data-tone={thing.tone}>{thing.words}</span>
        </Fragment>
      ))}
    </span>
  )
}

/** The Layers pane's icons for a layer whose eye is closed and for a locked one. */
const WHERE_ICONS = { hidden: EyeOff, locked: Lock } as const

/** Where a neighbour is that cannot be taken in hand, in the place of what its line says. */
function Where({ kept, layer }: { kept: Obstacle; layer: string }) {
  const { icon, words } = whereWords(kept, layer)
  const Icon = icon && WHERE_ICONS[icon]
  return (
    <span className="neighbours__where">
      {Icon && <Icon aria-hidden="true" />}
      {words}
    </span>
  )
}

/**
 * A neighbour's name, on up to two lines (the sheet cuts it there). Where it is cut, the kit's tooltip says it
 * whole to a pointer that rests on it: names begin alike ("Amazon Simple Storage Service…"), and a room reads
 * what the presenter points at. Whether it is cut is asked as the pointer comes: only the page knows.
 */
function Name({ name }: { name: string }) {
  const [cut, setCut] = useState(false)
  return (
    <Tooltip content={cut ? name : ''}>
      <span className="neighbours__name" onPointerEnter={(enter) => setCut(enter.currentTarget.scrollHeight > enter.currentTarget.clientHeight + 1)}>
        {name}
      </span>
    </Tooltip>
  )
}

/**
 * One neighbour: its picture, its name and under it what its line says, or where it is where it cannot be taken
 * in hand. `home`: the layer of the shape the map is for; a neighbour on another layer wears that layer's
 * colour. `lit`: it looks as under a hand. `press`: what a press on it does; null where the tile is to read. `says`: what is SEEN under the name
 * in place of what its line says, on a card that has said the line already (./LineEnds.tsx); a layer's name
 * among it is left out of what the tile is called, which says the layer itself.
 */
export function TileOf({ tile, doc, home, lit = false, press, says }: { tile: Tile; doc: ArchDocument; home: NodeItem['layerId']; lit?: boolean; press: (() => void) | null; says?: readonly Said[] }) {
  const name = shapeName(tile.other)
  const layer = layerById(doc, tile.other.layerId)
  const layerName = layer?.name.trim() ?? ''
  const elsewhere = layer !== undefined && layer.id !== home ? layer : null
  const said = tile.barred === null ? (says ?? lineSays(doc, tile.joined)) : []
  const saidWords = said.map((thing) => thing.words).filter((words) => says === undefined || words !== layerName)
  // A neighbour that is not on the stage is gone to only where the door will show it: where it will not, a press says why.
  const goes = press !== null && (!notShown(tile) || wouldShow(tile.other.id))
  const label = tile.barred === null ? tileLabel(name, saidWords, elsewhere && layerName !== '' ? layerName : null, goes) : barredLabel(tile.barred, name, layerName, goes)
  return (
    <Part
      className="neighbours__tile"
      press={press}
      label={label}
      data-shape={tile.other.id}
      data-not-shown={notShown(tile) ? '' : undefined}
      data-layer={elsewhere ? '' : undefined}
      data-lit={lit ? '' : undefined}
      style={elsewhere ? ({ '--neighbours-layer': elsewhere.color } as CSSProperties) : undefined}
    >
      <span className="neighbours__picture" style={{ background: backgroundOf(doc) }}>
        <ShapePicture node={tile.other} background={backgroundOf(doc)} size={16} />
      </span>
      <Name name={name} />
      {tile.barred === null ? <Says said={said} /> : <Where kept={tile.barred} layer={layerName} />}
    </Part>
  )
}

/** What the parts of one map share: the drawing, the shape, and what a press does. */
interface Hands {
  doc: ArchDocument
  shape: NodeItem
  /** The neighbour whose tile is lit; null where none is. */
  lit: ID | null
  /** What a press on a neighbour's tile does; null where that tile is to read (on a card that keys brought; in front of a room, one that is not shown). */
  goTo: (tile: Tile) => (() => void) | null
  /** What a press on "and 4 more" and on the one line does: the card of the same shape, open; null on a card that is to read and on the one that a recording shows, where they are plain words. */
  openWhole: (() => void) | null
  /** The diagram above the open one, where the shapes outside stand, with its name; null at the top diagram. */
  above: ReturnType<typeof diagramAbove>
  /** What a press on the tile of a shape outside does, handed the click: it leaves the diagram for that shape; null where no press leaves. */
  leave: (row: OutsideRow) => ((click: MouseEvent) => void) | null
  /** The card is to read: keys brought it, and no part of its map is a button. */
  read: boolean
}

/**
 * The line over the tiles of the shapes outside the open diagram on a side: how many those shapes are. Where
 * some have no tile (`behind`) it is a button that opens the card whole, which lists every one. `over`: the
 * side has no neighbour inside, and this line stands where the side's own would.
 */
function OutsideHead({ side, shapes, behind, over, openWhole }: { side: Side; shapes: number; behind: number; over: boolean; openWhole: Hands['openWhole'] }) {
  const press = behind > 0 ? openWhole : null
  return (
    <Part className={over ? 'neighbours__head neighbours__subhead' : 'neighbours__subhead'} data-side={over ? side : undefined} press={press} label={press ? outsideAllLabel(side, shapes) : undefined}>
      {outsideHead(side, shapes)}
    </Part>
  )
}

/**
 * One side of the map: over it how many neighbours it has, under that its tiles in `rows` rows, each with its
 * stroke, and LAST the shapes outside the open diagram that lead here, under a line that counts them
 * (./outside.ts says which of them get a tile; ./OutsideTile.tsx draws one). Where the doorway of the open
 * diagram leads to a side that has no neighbour, that line stands over the side: never "Nothing". The stroke
 * of an outside shape is still: it is no way of this diagram.
 */
function SideOf({ side, tiles, rows, outside, hands }: { side: Side; tiles: readonly Tile[]; rows: number; outside: readonly OutsideRow[]; hands: Hands }) {
  const { doc, shape, lit, goTo, openWhole, above, leave, read } = hands
  const row = listed(tiles, rows)
  const beyond = outsideShown(outside, tiles.length, rows)
  const lineOverOutside = (over: boolean) => <OutsideHead side={side} shapes={outside.length} behind={beyond.behind} over={over} openWhole={openWhole} />
  return (
    <>
      {tiles.length > 0 || outside.length === 0 ? (
        <span className="neighbours__head" data-side={side}>
          {sideHead(side, tiles.length, isInsideSubDiagram(doc) ? openDiagramName(doc) : null)}
        </span>
      ) : (
        lineOverOutside(true)
      )}
      {(tiles.length > 0 || outside.length > 0) && (
        <ul className="neighbours__tiles" data-side={side}>
          {row.tiles.map((tile) => (
            <li key={tile.other.id}>
              <TileOf tile={tile} doc={doc} home={shape.layerId} lit={tile.other.id === lit} press={goTo(tile)} />
              <Stroke drawn={tile.joined[0].connector.style} way={wayOfTile(tile)} />
            </li>
          ))}
          {row.more > 0 && (
            <li>
              <Part className="neighbours__more" press={openWhole}>
                {moreWords(row.more, row.moreNotShown)}
              </Part>
              <Stroke way={wayOfMore(tiles.slice(row.tiles.length))} />
            </li>
          )}
          {tiles.length > 0 && outside.length > 0 && <li className="neighbours__sub">{lineOverOutside(false)}</li>}
          {above &&
            beyond.rows.map((one) => (
              <li key={`outside ${one.other.id}`} data-slim={beyond.slim ? '' : undefined}>
                <OutsideTile row={one} above={above.frame} aboveName={above.name} background={backgroundOf(doc)} slim={beyond.slim} press={leave(one)} read={read} />
                <Stroke drawn={one.ways[0].connector.style} />
              </li>
            ))}
        </ul>
      )}
    </>
  )
}

/** The shape itself, in the middle: its picture and under it its own name (in AI factory the card's head says its kind). */
function Self({ shape, doc }: { shape: NodeItem; doc: ArchDocument }) {
  return (
    <div className="neighbours__self">
      <span className="neighbours__self-picture" style={{ background: backgroundOf(doc) }}>
        <ShapePicture node={shape} background={backgroundOf(doc)} size={28} />
      </span>
      <span className="neighbours__self-name">{shapeName(shape)}</span>
    </div>
  )
}

/**
 * The keys' way to a neighbour, on a card that keys brought: the command that opens the card and the list of
 * commands with its key, each read from its command. The sheet takes this line away on a card that says "More",
 * which names the same way: it is said once.
 */
function KeysWay() {
  const listKey = liveChord(FIND_A_COMMAND)
  return (
    <span className="neighbours__keys">
      {KEYS_WAY}: “{getCommand(WHAT_IS_OPEN)?.title}” in “{getCommand(FIND_A_COMMAND)?.title}” {listKey && <Kbd chord={listKey} />}
    </span>
  )
}

/**
 * The two sides of a shape's map as the drawing and the interface stand now. WHICH neighbour can be taken in
 * hand and WHY one cannot is the dialogs' one rule (`keptFromHand`): a neighbour that is not on the stage says
 * so before its layer's lock or dim. WHETHER a press shows one that is not on the stage is the door's
 * (`wouldShow` of ./shows.ts).
 */
function useSides(doc: ArchDocument, shape: NodeItem): Record<Side, Tile[]> {
  const neighbours = useMemo(() => neighboursOf(doc, shape.id), [doc, shape.id])
  // What can be taken in hand, and what a press will show, is the interface's to say too (the layers in focus,
  // the zoom's ghosts, "show only", "Show this layer and those beneath"): the map is drawn anew whenever it
  // says something else of these neighbours.
  useUI(() => {
    const kept = keptFromHand(doc)
    const says = (shape: NodeItem): string => {
      const why = kept(shape)
      return offStage(why) && wouldShow(shape.id) ? `${why}, shown by a press` : (why ?? '')
    }
    return neighbours.map((one) => says(one.other)).join(' ')
  })
  return sidesOf(doc, neighbours, keptFromHand(doc))
}

/** What the card of a shape shows beside its map. `read`: keys brought the card, so it says the keys' way under the map. */
function besideOf(doc: ArchDocument, shape: NodeItem, read: boolean): Beside[] {
  const shows: [Beside, boolean][] = [
    ['inside', diagramInside(doc, shape) !== undefined],
    ['words', explanationOf(doc, shape.explainedBy) !== undefined],
    ['keys', read],
    ['within', isInsideSubDiagram(doc)],
  ]
  return shows.filter(([, there]) => there).map(([one]) => one)
}

/**
 * In the card that is open the map's own box scrolls, and the tile that takes the keyboard is brought into it
 * by the least move. The browser does that itself at every stop of Tab but one: where the round begins again
 * the kit moves the keyboard without scrolling (`trapTab` of ../kit/focus.ts), and the first tile would hold
 * the keyboard out of sight. A page with no layout (a test's) scrolls nothing and has no such method.
 */
const comesIntoTheBox = (focus: FocusEvent<HTMLElement>): void => focus.target.scrollIntoView?.({ block: 'nearest' })

/** The card a map stands in: the map is a part of its card's face. */
const cardOf = (map: HTMLElement | null): HTMLElement | null => map?.parentElement ?? null

/** The tiles of one side of a map that are buttons, in their order. */
const tilesOf = (map: HTMLElement, side: Side): HTMLElement[] => [...map.querySelectorAll<HTMLElement>(`[data-side='${side}'] > li > button[data-shape]`)]

/**
 * Where the keyboard stands after a hop: on the first way out that is NOT ON THE WAY BACK (`left`: the shapes
 * the walk came by), so that Enter, Enter, Enter walks down a line and not round a circle: the line that leads
 * back to where the work came from ("failed") is often a shape's first. Where every way out is on the way
 * back, on the first; with nothing going out, on the first tile of "Comes in"; with none, on "Back".
 */
function firstWayOut(map: HTMLElement, left: readonly ID[]): HTMLElement | null {
  const out = tilesOf(map, 'out')
  return out.find((tile) => !left.includes(tile.dataset.shape ?? '')) ?? out[0] ?? tilesOf(map, 'in')[0] ?? map.querySelector<HTMLElement>('button.neighbours__back')
}

/** True once a card is drawn at its own size: the kit's panel opens with a scale, and a box measured meanwhile is too small. */
const atItsSize = (card: HTMLElement): boolean => Math.abs(card.getBoundingClientRect().width - card.offsetWidth) < 0.5

/** True for the key that goes back along the hops (`BACK_KEY`), with no other key held. */
const goesBack = (key: KeyboardEvent): boolean => key.key === 'Enter' && key.shiftKey && !key.ctrlKey && !key.metaKey && !key.altKey

/** True for Enter while it is held down, alone or as the key that goes back: the key's own repeat, which presses what holds the keyboard again and again. */
const heldEnter = (key: KeyboardEvent): boolean => key.key === 'Enter' && key.repeat

/** Where a map stands on the page. */
type MapRef = RefObject<HTMLDivElement | null>

/**
 * THE KEYBOARD IS PUT ON THE FIRST WAY OUT of a card a hop arrived at (`arrival`: that card's opening), at
 * every hop and before a key can arrive, so that Enter, Enter, Enter walks on: the kit's panel takes the
 * keyboard only as it mounts, a card that stays at its corner is the same panel, the tile that was pressed
 * leaves the page with the old card, and not every browser gives the keyboard to a button the pointer pressed.
 * `left`: the way back to that card.
 */
function useKeyboardOnTheWayOut(map: MapRef, arrival: WhatIsItem | null, left: readonly ID[]): void {
  useLayoutEffect(() => {
    if (arrival && map.current) firstWayOut(map.current, left)?.focus()
  }, [arrival, map, left])
}

/** A shape outside the open diagram where it takes a press (./OutsideTile.tsx): Enter there leaves the diagram. */
const OUTSIDE_STOP = 'button[data-outside]'

/**
 * THE KEYBOARD NEVER STANDS ON A SHAPE OUTSIDE AS A CARD OPENS. The kit's panel gives the keyboard to its first
 * stop as it mounts, and on a side with no neighbour inside that stop is the outside shape's tile: Enter
 * straight after "What is this shape?" would leave the diagram, where it went to a neighbour before such a
 * shape had a tile. So the keyboard goes on to the card's first stop that is no shape outside, which is where
 * it stood then; Tab reaches the tile as before.
 */
function useKeyboardOpensInside(map: MapRef): void {
  useEffect(() => {
    const held = document.activeElement
    const card = cardOf(map.current)
    if (!card || !held?.matches(OUTSIDE_STOP) || !map.current?.contains(held)) return
    tabbables(card)
      .find((stop) => !stop.matches(OUTSIDE_STOP))
      ?.focus({ preventScroll: true })
  }, [map])
}

/**
 * Tells the hop once the card of `arrival` STANDS (`cardStands` of ./hop.ts), and after that once the camera
 * RESTS (`shapeRests`). The card says its size and is stood anew before the first paint
 * (../whatIs/OpenCard.tsx): a frame later it stands at its place, and once the kit's panel has opened, at its
 * size. The camera is asked in every frame until its move is over. WHEN THE STAGE HAS ANOTHER SIZE the camera
 * is asked again, and the card is placed anew once it rests.
 */
function useCardStands(map: MapRef, arrival: WhatIsItem | null): void {
  useEffect(() => {
    if (!arrival) return
    let stood = false
    let frame = 0
    const asks = (): void => {
      const card = cardOf(map.current)
      if (!card) return
      // While the small map has the view out the card keeps its place: nobody is told until the view is home (./peek.ts).
      if (viewIsOut()) return void (frame = requestAnimationFrame(asks))
      if (!stood && atItsSize(card)) {
        cardStands(card)
        stood = true
      }
      if (stood && cameraRests()) shapeRests(card)
      else frame = requestAnimationFrame(asks)
    }
    const asksAnew = (): void => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(asks)
    }
    asksAnew()
    const stopWatching = onStageResized(asksAnew)
    return () => {
      cancelAnimationFrame(frame)
      stopWatching()
    }
  }, [arrival, map])
}

/**
 * THE KEYS OF TRAVELLING, while they are `heard`: at the card, before any part of it hears the key. `BACK_KEY`
 * goes back wherever in the card the keyboard stands, so that Enter presses no button on the way; heard where
 * no way back is left too: the key that goes back never presses a tile, which would go on. ENTER HELD DOWN IS
 * ONE HOP: after a hop the keyboard is on the next way out, and the key's own
 * repeats would walk on for as long as it is held, so a repeat presses nothing in the card and goes back no
 * further. Two Enters, each a key of its own, are two hops.
 */
function useTravelKeys(map: MapRef, heard: boolean, goBack: () => void): void {
  useEffect(() => {
    const card = cardOf(map.current)
    if (!card || !heard) return
    const hear = (key: KeyboardEvent): void => {
      if (!goesBack(key) && !heldEnter(key)) return
      key.preventDefault()
      key.stopPropagation()
      if (!key.repeat) goBack()
    }
    card.addEventListener('keydown', hear, true)
    return () => card.removeEventListener('keydown', hear, true)
  }, [map, heard, goBack])
}

/**
 * TRAVELLING from the map of a card (./hop.ts). `pressed` says the press a hop begins with: the hand, and where
 * this card stands. `back` and `goBack` are the way back (./trail.ts), in the card that is `open`. `keyed`: the
 * keyboard travels too. In front of a room no keyboard is moved and no key is heard: "Back" is pressed by the
 * pointer.
 */
function useTravel(map: MapRef, open: boolean, by: WhatIsAt['by']) {
  const keyed = useUI((s) => !s.presenting) && open
  const arrival = useArrival()
  const left = useTrailNow()
  const pressed = useCallback((): Pressed => {
    const card = cardOf(map.current)?.getBoundingClientRect()
    return { by, corner: card ? { left: card.left, top: card.top } : null }
  }, [by, map])
  const goBack = useCallback(() => hopBack(pressed()), [pressed])
  useKeyboardOnTheWayOut(map, keyed ? arrival : null, left)
  useKeyboardOpensInside(map)
  useCardStands(map, open ? arrival : null)
  useTravelKeys(map, keyed, goBack)
  return { pressed, goBack, back: open ? backFrom(left) : null, keyed }
}

/** The way back along the hops (./trail.ts), the map's first row in a card a hop arrived at. `keyed`: the key that goes back is heard, and drawn on its cap. */
function Back({ to, keyed, press }: { to: NodeItem; keyed: boolean; press: () => void }) {
  return (
    <button type="button" className="neighbours__back" {...pressEveryTime(press)}>
      <ArrowLeft aria-hidden="true" />
      <span className="neighbours__back-name">{backWords(shapeName(to))}</span>
      {keyed && <Kbd chord={BACK_KEY} />}
    </button>
  )
}

/**
 * What the page says of a map as it is drawn in its card (`Measured` of ./map.ts), with what the card holds
 * `beside` the map's box, in pixels. `most`: how high the card may be. The map's rows make it as high as its
 * content with its padding and its hairline, whether its box cuts them or not. Null on a page with no layout
 * (a test's), which measures nothing.
 */
function onPage(map: HTMLElement, most: number): (Measured & { beside: number }) | null {
  const card = cardOf(map)
  if (!card || card.offsetHeight === 0) return null
  const beside = card.offsetHeight - map.offsetHeight
  return { beside, has: most - beside, needs: map.scrollHeight + map.offsetHeight - map.clientHeight }
}

/** What the page has said of the rows of a card, for the height it gave way to. */
interface Tried extends Fit {
  /** The height the card may have that this was tried for: a card that gives way again is tried anew. */
  most: number
  /** What the card holds beside the map's box, in pixels. */
  beside: number
}

/**
 * THE ROWS OF THE MAP ON A CARD THAT GAVE WAY IN HEIGHT (`gaveWayTo`: the pixels it may be high now; undefined
 * for a card that never did, which is drawn once with the rows `counted` for it). Such a card begins with the
 * `counted` rows too, which cut nothing; then a row more is tried for as long as the card holds it by what its
 * parts measure on the page (`nextFit` of ./map.ts; no more than are `worth` drawing), each try before the page
 * is painted. Answers the rows to draw and, once the page has said it, what the card holds `beside` the map's
 * box, in pixels.
 */
function useRowsThatFit(mapRef: MapRef, counted: number, gaveWayTo: number | undefined, worth: number): { rows: number; beside: number | null } {
  const [tried, setTried] = useState<Tried | null>(null)
  const now = tried !== null && tried.most === gaveWayTo ? tried : null
  const { rows, tooMany }: Fit = now ?? { rows: counted, tooMany: Infinity }
  const beside = now?.beside ?? null
  /** Asks the page about a card that may be `most` px high, and draws anew only where it says something new: so this settles, as the place of a floating thing does (../kit/useFloating.ts). */
  const ask = useCallback(
    (most: number) => {
      const measured = mapRef.current && onPage(mapRef.current, most)
      if (!measured) return
      const next = nextFit({ rows, tooMany }, measured, worth)
      if (next.rows !== rows || next.tooMany !== tooMany || measured.beside !== beside) setTried({ ...next, most, beside: measured.beside })
    },
    [mapRef, worth, rows, tooMany, beside],
  )
  // After every drawing of the map: its rows, what the card says over it and the height the card may have can each have changed.
  useLayoutEffect(() => {
    if (gaveWayTo !== undefined) ask(gaveWayTo)
  })
  return { rows, beside }
}

/**
 * The small map of a shape's neighbours, the last part of the card that says what a shape is (a small flat
 * map that shows what else is connected to the shape, each of them to press), in both interfaces: what comes
 * in on the left, the shape in the middle, what goes out on the right, each neighbour by its picture and name
 * with what its line says. A press on a neighbour goes to it, and its own card comes where this one stood
 * (./hop.ts); in a card a hop arrived at the map's first row leads back (./trail.ts). A press on a
 * part of the map that is no button is the card's to answer, as anywhere on its plate: the stage's on a card
 * that came to a hand (../whatIs/stageButtons.ts). In a diagram inside a shape, the shapes OUTSIDE it that lead
 * to the shape stand last on their side, marked as outside, and a press on one leaves the diagram for it
 * (./OutsideTile.tsx). Nothing for a shape that no connector joins to another shape
 * of the open diagram and that the doorway of the open diagram does not lead to. The marks of which way each
 * connector carries are shown in both interfaces, as they are on the stage (./useHoverFlow.ts). Each shape has the
 * name and the picture that the stage draws it with, in the phase shown and at the step of a told story.
 */
export function NeighbourMap(props: NeighbourMapProps) {
  const { shape, by } = props
  const doc = useDrawnForShape(shape.id)
  // The shapes outside have the names that the arrows at the rim say: in the phase in hand, as a person who goes there finds them.
  const file = useDoc((s) => s.doc)
  const phase = useUI((s) => s.phaseHolds?.phase)
  const presenting = useUI((s) => s.presenting)
  const sides = useSides(doc, shape)
  const outside = useMemo(() => outsideRows(fromOutsideNow(file, shape.id), (other) => shapeThere(file, other)), [file, shape.id, phase])
  // Before a room and in a capture nothing leaves the diagram: the door's own condition, asked whenever the interface changes. The card that a recording shows looks as it did while it was made; it takes no press.
  const filmed = useUI((s) => s.filmCard !== null)
  const leaves = useUI(() => filmed || !nothingGoes())
  const map = useRef<HTMLDivElement | null>(null)
  const travel = useTravel(map, props.open === true, by)
  const backTo = usePartOnStage((drawn) => (travel.back ? shapeIn(drawn.nodes, travel.back.to) : undefined))
  useNoSecondPress()
  usePeek(map, shape.id)
  const flow = useHoverFlow('shape', shape.id)
  // A card that keys brought is to read: a move of the pointer toward it would take it away.
  const pressed = props.open === true || by === 'pointer'
  // The room of a card that comes to a hand; the card that is open lists every neighbour, and its map scrolls.
  const room = props.open ? null : { most: props.most ?? mostOfStage(), presenting, beside: besideOf(doc, shape, !pressed) }
  // Under a wait's card the map is its one line whatever the card holds: no row is tried there.
  const fit = useRowsThatFit(map, room ? rowsFor(room) : Infinity, props.open || props.folded === true ? undefined : props.most, rowsWorthTrying({ in: { length: sides.in.length + outside.in.length }, out: { length: sides.out.length + outside.out.length } }))
  if (!hasMap(file, shape.id)) return null
  const { rows } = fit
  const folded = !props.open && (props.folded === true || folds(sides, rows))
  const hands: Hands = {
    doc,
    shape,
    lit: props.open ? null : (props.lit ?? null),
    // In front of a room no press changes the drawing: a neighbour that is not shown is to read there.
    goTo: (tile) => (pressed && !(presenting && notShown(tile)) ? () => hop(shape.id, tile.other.id, travel.pressed()) : null),
    openWhole: pressed && !filmed ? () => openCard({ node: shape.id }, by, travel.pressed().corner ?? undefined) : null,
    above: diagramAbove(doc),
    // By the one door out of a diagram, which swallows the second press of a double click itself: the map leaves the page with the diagram.
    leave: (row) => (pressed && leaves ? (click) => void goOutside({ edgeId: row.ways[0].connector.id, end: row.ways[0].end }, shape.id, pressOf(click.nativeEvent)) : null),
    read: !pressed,
  }
  // For the sheet, where the map draws its rows: its own box leaves the card as much of its height as the count of rows left it, or as the page measured on a card that gave way.
  const besideTheBox = room && !folded ? ({ '--neighbours-beside': fit.beside === null ? `${besideTheMap(room)}em` : `${fit.beside}px` } as CSSProperties) : undefined
  return (
    <>
      <div ref={map} className="neighbours" role="group" aria-label={MAP_LABEL} data-open={props.open ? '' : undefined} data-folded={folded ? '' : undefined} data-flow={flow} style={besideTheBox} onFocus={props.open ? comesIntoTheBox : undefined}>
        {backTo && <Back to={backTo} keyed={travel.keyed} press={travel.goBack} />}
        {folded ? (
          <Part className="neighbours__fold" press={hands.openWhole}>
            {foldWords({ in: sides.in.length, out: sides.out.length }, { in: outside.in.map((row) => shapeName(row.other)), out: outside.out.map((row) => shapeName(row.other)) }, notShownAmong(sides))}
          </Part>
        ) : (
          <div className="neighbours__sides" data-joined={SIDES.filter((side) => sides[side].length + outside[side].length > 0).join(' ') || undefined}>
            {SIDES.map((side) => (
              <SideOf key={side} side={side} tiles={sides[side]} rows={rows} outside={outside[side]} hands={hands} />
            ))}
            <Self shape={shape} doc={doc} />
          </div>
        )}
        <PeekSays />
      </div>
      {!pressed && <KeysWay />}
    </>
  )
}

