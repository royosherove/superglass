import type { CSSProperties } from 'react'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { connectorIn } from '../../model/neighbours'
import type { ID } from '../../model/types'
import { bridge, worldToScreen } from '../../scene/bridge'
import { textBoxesOf } from '../../scene/factory/stageText'
import { drawnRoutes } from '../../scene/handles/carried'
import { filmModelKeeps } from '../../scene/miniature/filmModelLaid'
import { cubeCorner, cubeDrawn } from '../../scene/stage/cubeShown'
import { cubeCornerOf } from '../../scene/stage/freeNow'
import { useDoc } from '../../store/docStore'
import type { FilmCardLaid } from '../../store/filmCardLaid'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { screenBounds, selectionWorldPoints } from '../inspector/anchor'
import type { ScreenRect } from '../inspector/anchor'
import type { Box } from '../kit/placement'
import { boxOf } from '../kit/useFloating'
import type { Around } from '../lineCard/placeOrder'
import { BESIDE } from '../suggest/place'
import { FROM_EDGE } from './place'
import { audienceSizes } from './sizes'

/*
 * What the card asks of the stage: where it is in the window, where a shape, a connector and a connector's text
 * stand on the screen, how high a card may be there, and how high it is at the least. A shape is read as the
 * stage draws it (src/store/shapeOnStage.ts): under a phase from which on it stands elsewhere, has another size
 * or wears another name, a card and a menu stand by the shape that a person sees.
 */

/** The stage as a box of the window; null where there is none. */
export const stageOnScreen = (): Box | null => boxOf(bridge.root?.gl.domElement)

/** A shape alone is asked about: no connector's route is needed. */
const NO_ROUTES: ReadonlyMap<ID, RoutedEdge> = new Map()

/** The edges of a part of the screen, as the box the kit places things by. */
export const asBox = (rect: ScreenRect | null): Box | null => (rect ? { left: rect.left, top: rect.top, width: rect.right - rect.left, height: rect.bottom - rect.top } : null)

/** The box of a shape on the screen, with the name that lies under it; null while the camera does not see it. */
export function shapeOnScreen(id: ID): Box | null {
  return asBox(screenBounds(selectionWorldPoints(withShapesOnStage(useDoc.getState().doc), [id], [], NO_ROUTES), worldToScreen))
}

/**
 * Where a menu about shapes opens, in pixels of the window: beside the upper right-hand corner of the shapes, so
 * that they are seen beside its rows; in the window's upper middle where the stage shows none of them.
 */
export function besideShapes(ids: readonly ID[]): { x: number; y: number } {
  const boxes = ids.flatMap((id) => shapeOnScreen(id) ?? [])
  if (boxes.length === 0) return { x: window.innerWidth / 2, y: window.innerHeight / 3 }
  return { x: Math.max(...boxes.map((box) => box.left + box.width)) + BESIDE, y: Math.min(...boxes.map((box) => box.top)) }
}

/**
 * Where the scene wrote the readable names of the shapes in hand, or the lines under shapes, in the last frame
 * (src/scene/factory/stageText.ts), as boxes of the window: for who keeps clear of what is written at a shape in
 * hand as well as of the shape. None where there is no stage.
 */
export function textsOnScreen(owner: 'hand' | 'badges'): Box[] {
  const stage = stageOnScreen()
  return stage ? textBoxesOf(owner).map((box) => ({ left: stage.left + box.x, top: stage.top + box.y, width: box.width, height: box.height })) : []
}

/** Where a connector stands on the screen, as far as its moving goes: the box of the two shapes it joins. */
export function connectorOnScreen(id: ID): Box | null {
  const doc = withShapesOnStage(useDoc.getState().doc)
  const edge = connectorIn(doc.edges, id)
  return edge ? asBox(screenBounds(selectionWorldPoints(doc, [edge.source.nodeId, edge.target.nodeId], [], NO_ROUTES), worldToScreen)) : null
}

/**
 * Where a connector's text stands on the screen, as a box of no size: the middle of its longest leg, or where a
 * person moved the text along the line; the card of a wait stands there for a connector too. Null while the
 * camera does not see it.
 */
export function labelOnScreen(id: ID): Box | null {
  const at = drawnRoutes(withShapesOnStage(useDoc.getState().doc)).get(id)?.labelAt
  const seen = at ? worldToScreen(at) : null
  return seen && !seen.behind ? { left: seen.x, top: seen.y, width: 0, height: 0 } : null
}

/**
 * What stands round a connector on the screen, for its card's place (src/ui/lineCard/placeOrder.ts): the two
 * shapes it joins (`ends`), each with the name that lies under it. Read by who asks as the card's place is
 * chosen, never in a frame.
 */
export function aroundOnScreen(ends: readonly ID[]): Around {
  return { ends: ends.map(shapeOnScreen).filter((box) => box !== null) }
}

/** The cards of the page that stand in a corner of the stage and are no bar of it: the list of the layers hidden here, the cards at the top right (a newer release, an extension's offer) and the card of a new pack; with them the watch window of a paused run, where it stands now: whole or folded, wherever a person dragged it. */
const CARDS_IN_CORNERS = '.layers-hidden, .xt-corner, .pack-card, .watch-window'

/** The boxes of the browser's window in which what a `selector` finds on the page is drawn. */
const boxesOnPage = (selector: string): Box[] =>
  [...document.querySelectorAll(selector)]
    .map((element) => element.getBoundingClientRect())
    .filter((box) => box.width > 0 && box.height > 0)
    .map(({ left, top, width, height }) => ({ left, top, width, height }))

/**
 * What stands in the corners of `stage` beside its bars, for a card that stands in a corner (./corner.ts): the
 * view cube, which the scene draws, the cards of the page there and the watch window. Boxes of the browser's
 * window, read as the card's place is asked for.
 */
export function inCornersOnScreen(stage: Box): Box[] {
  const cube = cubeCornerOf(stage)
  return [...(cube ? [{ left: stage.left + cube.x, top: stage.top + cube.y, width: cube.width, height: cube.height }] : []), ...boxesOnPage(CARDS_IN_CORNERS)]
}

/**
 * Where the corner of Record stands (src/ui/record/RecordCorner.tsx), with every button that is in it, and the
 * list of the kept recordings that hangs under it while it is open (src/ui/record/TakeList.tsx): a card
 * keeps off both in a corner of the stage and beside its item. They are no bar of the stage, so the free part of
 * the stage and the camera are the same with them as without. None where Record is off.
 */
export const recordOnScreen = (): Box[] => boxesOnPage('.record-corner, .take-list')

/** Where the bar of the data flow stands, with the line over it once something has flowed (src/ui/FlowBar.tsx): Play leaves it on the page. */
const flowBarOnScreen = (): Box[] => boxesOnPage('.flowbar__bar, .flowbar__readout')

/** Where the pointer rested as the card that a recording shows came, on this `stage`, as a box of no size. */
export function pointerInFilm(stage: Box, { pointer }: FilmCardLaid): Box {
  return { left: stage.left + pointer.x * stage.width, top: stage.top + pointer.y * stage.height, width: 0, height: 0 }
}

/**
 * What a recording draws over the stage that the card in it keeps off, as boxes of the browser's window: the view
 * cube where it is drawn, the arrow where the pointer rested, and what the small 3D model over a shape keeps
 * (src/scene/miniature/filmModelLaid.ts). The bars and cards of the page are in no recording, so the card stands
 * where they are; but where it is seen on the page itself it keeps off the corner of Record and the bar of the data flow, which lie over it.
 */
export function drawnInFilm(stage: Box, laid: FilmCardLaid): Box[] {
  const cube = cubeDrawn(useUI.getState()) ? cubeCorner(stage) : null
  const at = pointerInFilm(stage, laid)
  return [
    ...(cube ? [{ left: stage.left + cube.x, top: stage.top + cube.y, width: cube.width, height: cube.height }] : []),
    ...(laid.arrow ? [{ ...laid.arrow, left: at.left + laid.arrow.left, top: at.top + laid.arrow.top }] : []),
    ...filmModelKeeps().map((box) => ({ left: stage.left + box.x, top: stage.top + box.y, width: box.width, height: box.height })),
    ...(laid.seen ? [...recordOnScreen(), ...flowBarOnScreen()] : []),
  ]
}

/** How wide a card in a corner of `stage` may be, for its sheet to read (./whatIs.css): the stage less the card's distance from both edges. */
export function widestInCorner(stage: Box | null): CSSProperties {
  return stage ? ({ '--whatis-widest': `${stage.width - 2 * FROM_EDGE}px` } as CSSProperties) : {}
}

/** How much of the stage's height a card takes at the most: its words give way first (./whatIs.css). */
const MOST_OF_STAGE = 0.6

/** The stage's height in pixels of the window; the window's where there is no stage. */
const stageHeight = (): number => bridge.root?.size.height ?? window.innerHeight

/** How high a card may be on this stage, in pixels of the window. */
export const mostOfStage = (): number => Math.floor(MOST_OF_STAGE * stageHeight())

/**
 * The sizes a card is given for its sheet to read: how high it may be on this stage, or the pixels a card that
 * found no free place was `lowered` to (./WhatIsCard.tsx), and a caption's sizes while someone presents
 * (./sizes.ts).
 */
export function cardSizes(presenting: boolean, lowered: number | null = null): CSSProperties {
  return { '--whatis-most': `${Math.min(lowered ?? Infinity, mostOfStage())}px`, ...(presenting ? audienceSizes(stageHeight()) : undefined) } as CSSProperties
}

/** A length as the page says it, in pixels; 0 where the page has none to say. */
const pixels = (length: string): number => Number.parseFloat(length) || 0

/**
 * How much of their height a card's words give, which give way first: all but two lines of them, less the line
 * "More" takes under words that are cut, where the card shows none yet. Nothing for words of two lines at the most.
 */
function wordsGive(card: HTMLElement): number {
  const words = card.querySelector<HTMLElement>(':scope > .whatis__words')
  if (!words) return 0
  const style = getComputedStyle(words)
  const line = pixels(style.lineHeight)
  const gives = words.offsetHeight - (2 * line + pixels(style.paddingTop) + pixels(style.borderTopWidth))
  if (gives <= 0) return 0
  return gives - (card.querySelector(':scope > .whatis__more') ? 0 : line)
}

/**
 * How much of its height the small map of a shape's neighbours gives (src/ui/neighbours), which draws fewer rows
 * in a card that is lowered and at last folds to one line: all but that line, taken as two lines of the card
 * under the map's own hairline. Nothing once it is folded.
 */
function mapGives(card: HTMLElement): number {
  const map = card.querySelector<HTMLElement>(':scope > .neighbours:not([data-folded])')
  if (!map) return 0
  const style = getComputedStyle(map)
  return Math.max(0, map.offsetHeight - (2 * pixels(getComputedStyle(card).lineHeight) + pixels(style.paddingTop) + pixels(style.borderTopWidth)))
}

/**
 * How high `card` is at the least ("never below the head, two lines of words and the
 * row"): its parts as they stand on the page, less what gives way.
 */
export function leastOf(card: HTMLElement): number {
  return card.offsetHeight - wordsGive(card) - mapGives(card)
}
