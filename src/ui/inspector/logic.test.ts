import { describe, expect, it } from 'vitest'
import { nodeFootprint } from '../../geometry/outline'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem, Vec3 } from '../../model/types'
import { CAPTION_GAP, captionBlock, nameOnStage } from '../../scene/nodes/labelLayout'
import { endShapeBoxes, raisedOnScreen, screenBounds, selectionWorldPoints } from './anchor'
import type { Projector } from './anchor'
import { arrangePositions } from './arrange'
import { describeFlowPart, flowPart } from './flowHints'
import { common, commonNumber, isMixed, MIXED, roundTo, unmix } from './mixed'
import { ANCHOR_SIDES, hasPosition, positionName, sideEnds, sideName } from './options'
import { isClearOfBars, placeToolbar, TOOLBAR_GAP, TOOLBAR_MARGIN } from './placement'
import { selectionDetail, selectionHint, selectionTitle, shapeName } from './summary'

describe('selectionTitle', () => {
  it('names what is selected', () => {
    expect(selectionTitle(0, 0)).toBe('Diagram')
    expect(selectionTitle(1, 0)).toBe('Shape')
    expect(selectionTitle(3, 0)).toBe('3 shapes')
    expect(selectionTitle(0, 1)).toBe('Connector')
    expect(selectionTitle(0, 4)).toBe('4 connectors')
    expect(selectionTitle(2, 1)).toBe('2 shapes, 1 connector')
    expect(selectionTitle(1, 2)).toBe('1 shape, 2 connectors')
    expect(selectionTitle(3, 0, { kind: 'whole', shapes: 3, notSelected: 0 })).toBe('Group of 3 shapes')
    expect(selectionTitle(2, 0, { kind: 'whole', shapes: 3, notSelected: 1 })).toBe('Group of 3 shapes')
    expect(selectionTitle(3, 2, { kind: 'whole', shapes: 3, notSelected: 0 })).toBe('Group of 3 shapes, 2 connectors')
    expect(selectionTitle(1, 0, { kind: 'one', shapes: 3 })).toBe('Shape')
    expect(selectionTitle(3, 0, null)).toBe('3 shapes')
  })
})

describe('selectionDetail', () => {
  const layer = 'l'
  const api = createNode({ id: 'api', layerId: layer, kind: 'hexagon', label: '  \nAPI gateway\n(public)' })
  const blank = createNode({ id: 'blank', layerId: layer, kind: 'cylinder', label: '   ' })
  const edge = createEdge({ id: 'e', source: 'api', target: 'blank' })
  const all = { api, blank }

  it('calls a shape by the first line of its text, or by its kind when it has none', () => {
    expect(shapeName(api)).toBe('API gateway')
    expect(shapeName(blank)).toBe('Cylinder')
  })

  it('says which one is selected, and nothing for several', () => {
    expect(selectionDetail([], [], all, 'My diagram')).toBe('My diagram')
    expect(selectionDetail([api], [], all, 'My diagram')).toBe('API gateway')
    expect(selectionDetail([], [edge], all, 'My diagram')).toBe('API gateway to Cylinder')
    expect(selectionDetail([api, blank], [], all, 'My diagram')).toBe('')
    expect(selectionDetail([api], [edge], all, 'My diagram')).toBe('')
  })

  it('says nothing about a connector whose ends are gone', () => {
    expect(selectionDetail([], [edge], { api }, 'My diagram')).toBe('')
  })
})

describe('selectionHint', () => {
  const layer = 'l'
  const agent = createNode({ id: 'agent', layerId: layer, concept: 'ephemeral-agent', label: 'Coding agent' })
  const reviewer = createNode({ id: 'reviewer', layerId: layer, concept: 'reviewer' })
  const box = createNode({ id: 'box', layerId: layer, kind: 'box', label: 'A box' })
  const edge = createEdge({ id: 'e', source: 'agent', target: 'reviewer' })

  it('says what the one selected shape is: its concept’s one line, as a sentence', () => {
    expect(selectionHint([agent], [])).toBe('Spins up for one task, then goes away.')
    expect(selectionHint([reviewer], [])).toBe('Someone who reviews and approves changes.')
  })

  it('says nothing for a basic shape, for a concept that is not in the catalogue, for several, for a connector and for nothing', () => {
    expect(selectionHint([box], [])).toBe('')
    expect(selectionHint([{ ...box, concept: 'no-such-concept' }], [])).toBe('')
    expect(selectionHint([agent, reviewer], [])).toBe('')
    expect(selectionHint([], [edge])).toBe('')
    expect(selectionHint([agent], [edge])).toBe('')
    expect(selectionHint([], [])).toBe('')
  })
})

describe('mixed values', () => {
  it('returns the shared value', () => {
    expect(common([{ a: 1 }, { a: 1 }], (x) => x.a)).toBe(1)
    expect(common([{ a: 'x' }], (x) => x.a)).toBe('x')
  })

  it('returns MIXED when items differ, and for an empty list', () => {
    expect(common([{ a: 1 }, { a: 2 }], (x) => x.a)).toBe(MIXED)
    expect(common([] as Array<{ a: number }>, (x) => x.a)).toBe(MIXED)
    expect(isMixed(common([{ a: true }, { a: false }], (x) => x.a))).toBe(true)
  })

  it('treats numbers that display the same as equal', () => {
    expect(commonNumber([{ v: 100 }, { v: 100.0000001 }], (x) => x.v)).toBe(100)
    expect(commonNumber([{ v: 0 }, { v: -0.0001 }], (x) => x.v)).toBe(0)
    expect(commonNumber([{ v: 1 }, { v: 1.2 }], (x) => x.v)).toBe(MIXED)
    expect(commonNumber([{ v: 0.3 }, { v: 0.34 }], (x) => x.v, 1)).toBe(0.3)
  })

  it('rounds without leaving a negative zero', () => {
    expect(Object.is(roundTo(-0.001, 2), 0)).toBe(true)
    expect(roundTo(1.005, 1)).toBe(1)
    expect(roundTo(12.345, 0)).toBe(12)
  })

  it('unmix swaps MIXED for a fallback', () => {
    expect(unmix(MIXED, null)).toBe(null)
    expect(unmix(7 as number | typeof MIXED, null)).toBe(7)
  })
})

/* ------------------------------------------------------------------ toolbar */

const stage = { width: 1000, height: 600 }
const bar = { width: 300, height: 36 }

describe('placeToolbar', () => {
  it('sits just above the selection, horizontally centred', () => {
    const p = placeToolbar({ bounds: { left: 400, right: 600, top: 300, bottom: 380 }, bar, stage })
    expect(p).toEqual({ x: 350, y: 300 - TOOLBAR_GAP - bar.height, side: 'above' })
  })

  it('flips below when there is no room above', () => {
    const p = placeToolbar({ bounds: { left: 400, right: 600, top: 30, bottom: 110 }, bar, stage })
    expect(p).toEqual({ x: 350, y: 110 + TOOLBAR_GAP, side: 'below' })
  })

  it('is pinned inside the stage when the selection fills it', () => {
    const p = placeToolbar({ bounds: { left: -50, right: 1200, top: -40, bottom: 700 }, bar, stage })
    expect(p).toEqual({ x: 350, y: TOOLBAR_MARGIN, side: 'above' })
  })

  it('stays inside the stage horizontally', () => {
    const left = placeToolbar({ bounds: { left: 0, right: 40, top: 300, bottom: 340 }, bar, stage })
    expect(left?.x).toBe(TOOLBAR_MARGIN)
    const right = placeToolbar({ bounds: { left: 960, right: 1000, top: 300, bottom: 340 }, bar, stage })
    expect(right?.x).toBe(stage.width - bar.width - TOOLBAR_MARGIN)
  })

  it('centres on the visible part of a selection that runs off the stage', () => {
    const p = placeToolbar({ bounds: { left: -2000, right: 500, top: 300, bottom: 340 }, bar, stage })
    expect(p?.x).toBe(250 - bar.width / 2)
  })

  it('centres a bar that is wider than the stage', () => {
    const p = placeToolbar({ bounds: { left: 10, right: 60, top: 300, bottom: 340 }, bar: { width: 1100, height: 36 }, stage })
    expect(p?.x).toBe(-50)
  })

  it('is hidden when the selection is off the stage', () => {
    expect(placeToolbar({ bounds: { left: 1100, right: 1300, top: 300, bottom: 340 }, bar, stage })).toBeNull()
    expect(placeToolbar({ bounds: { left: 100, right: 300, top: -200, bottom: -20 }, bar, stage })).toBeNull()
    expect(placeToolbar({ bounds: { left: 100, right: 300, top: 620, bottom: 700 }, bar, stage })).toBeNull()
  })

  it('does not flicker between the two sides at the threshold', () => {
    const needed = TOOLBAR_MARGIN + TOOLBAR_GAP + bar.height
    // Just enough room above: a bar that is above stays above…
    const barely = { left: 400, right: 600, top: needed + 2, bottom: needed + 82 }
    expect(placeToolbar({ bounds: barely, bar, stage, previous: 'above' })?.side).toBe('above')
    expect(placeToolbar({ bounds: barely, bar, stage, previous: null })?.side).toBe('above')
    // …but one that had to go below stays below until there is clearly room again.
    expect(placeToolbar({ bounds: barely, bar, stage, previous: 'below' })?.side).toBe('below')
    const roomy = { left: 400, right: 600, top: needed + 40, bottom: needed + 120 }
    expect(placeToolbar({ bounds: roomy, bar, stage, previous: 'below' })?.side).toBe('above')
  })

  it('returns whole pixels', () => {
    const p = placeToolbar({ bounds: { left: 400.4, right: 601.3, top: 300.7, bottom: 380.2 }, bar, stage })
    expect(Number.isInteger(p?.x)).toBe(true)
    expect(Number.isInteger(p?.y)).toBe(true)
  })
})

describe('placeToolbar for connectors', () => {
  const stage = { width: 1200, height: 800 }
  const bar = { width: 206, height: 38 }
  const touches = (p: { x: number; y: number }, r: { left: number; top: number; right: number; bottom: number }) =>
    p.x < r.right && p.x + bar.width > r.left && p.y < r.bottom && p.y + bar.height > r.top

  it('goes beside a connector that runs down between two shapes, not onto the upper one', () => {
    // "Order events" above, "Event archive" below, the connector between them.
    const upper = { left: 506, top: 322, right: 694, bottom: 385 }
    const lower = { left: 506, top: 585, right: 694, bottom: 648 }
    const bounds = { left: 600, top: 385, right: 600, bottom: 585 }
    const p = placeToolbar({ bounds, bar, stage, avoid: [upper, lower] })!
    expect(touches(p, upper)).toBe(false)
    expect(touches(p, lower)).toBe(false)
    // Level with the middle of the line, on its right.
    expect(p.x).toBe(600 + TOOLBAR_GAP)
    expect(p.y).toBe(485 - bar.height / 2)
    // Without the shapes to keep off it would sit on the upper one, as it used to.
    expect(touches(placeToolbar({ bounds, bar, stage })!, upper)).toBe(true)
  })

  it('goes above both shapes when a connector runs across a gap that is narrower than the bar', () => {
    const left = { left: 300, top: 350, right: 460, bottom: 430 }
    const right = { left: 560, top: 350, right: 720, bottom: 430 }
    const bounds = { left: 460, top: 390, right: 560, bottom: 390 }
    const p = placeToolbar({ bounds, bar, stage, avoid: [left, right] })!
    expect(touches(p, left)).toBe(false)
    expect(touches(p, right)).toBe(false)
    expect(p).toEqual({ x: 510 - bar.width / 2, y: 350 - TOOLBAR_GAP - bar.height, side: 'above' })
  })

  it('stays just above a connector whose shapes are out of its way', () => {
    const left = { left: 100, top: 350, right: 260, bottom: 430 }
    const right = { left: 900, top: 350, right: 1060, bottom: 430 }
    const bounds = { left: 260, top: 390, right: 900, bottom: 390 }
    expect(placeToolbar({ bounds, bar, stage, avoid: [left, right] })).toEqual({
      x: 580 - bar.width / 2,
      y: 390 - TOOLBAR_GAP - bar.height,
      side: 'above',
    })
  })

  it('falls back to the plain rule when no place is clear, and ignores shapes that are off the stage', () => {
    const everywhere = { left: 0, top: 0, right: 1200, bottom: 800 }
    const bounds = { left: 500, top: 300, right: 700, bottom: 500 }
    expect(placeToolbar({ bounds, bar, stage, avoid: [everywhere] })).toEqual(placeToolbar({ bounds, bar, stage }))
    const offStage = { left: 2000, top: 0, right: 2400, bottom: 300 }
    expect(placeToolbar({ bounds, bar, stage, avoid: [offStage] })).toEqual(placeToolbar({ bounds, bar, stage }))
  })
})

describe('placeToolbar among the other bars of the stage', () => {
  // The stage of a 1280 x 720 window, the bar of one selected shape, the breadcrumb of "Inside an agent" in the
  // top-left corner and the two view bars of the 3D view in the bottom-right one.
  const stage = { width: 932, height: 650 }
  const bar = { width: 608, height: 38 }
  const crumbs = { left: 12, top: 12, right: 343, bottom: 50 }
  const viewBars = { left: 662, top: 562, right: 920, bottom: 638 }
  const rectOf = (p: { x: number; y: number }, b = bar) => ({ left: p.x, top: p.y, right: p.x + b.width, bottom: p.y + b.height })
  const touches = (
    a: { left: number; top: number; right: number; bottom: number },
    b: { left: number; top: number; right: number; bottom: number },
  ) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

  it('goes below a shape when the place above it is under the breadcrumb', () => {
    // "Guardrail" in the 3D view: the place above it starts 19px below the top of the breadcrumb.
    const bounds = { left: 150, top: 97, right: 250, bottom: 140 }
    const before = placeToolbar({ bounds, bar, stage })!
    expect(before.side).toBe('above')
    expect(touches(rectOf(before), crumbs)).toBe(true)

    const p = placeToolbar({ bounds, bar, stage, bars: [crumbs, viewBars] })!
    expect(p).toEqual({ x: TOOLBAR_MARGIN, y: 140 + TOOLBAR_GAP, side: 'below' })
    expect(touches(rectOf(p), crumbs)).toBe(false)
  })

  it('stays where it was when no other bar is there', () => {
    const narrow = { width: 206, height: 38 }
    const bounds = { left: 700, top: 97, right: 800, bottom: 140 }
    // Level with the breadcrumb, but to the right of it.
    expect(placeToolbar({ bounds, bar: narrow, stage, bars: [crumbs, viewBars] })).toEqual(placeToolbar({ bounds, bar: narrow, stage }))
    // In the middle of the stage.
    const middle = { left: 400, top: 300, right: 520, bottom: 380 }
    expect(placeToolbar({ bounds: middle, bar, stage, bars: [crumbs, viewBars] })).toEqual(placeToolbar({ bounds: middle, bar, stage }))
    // A bar that is not on the stage is no bar at all.
    const away = { left: 2000, top: 12, right: 2300, bottom: 50 }
    const guardrail = { left: 150, top: 97, right: 250, bottom: 140 }
    expect(placeToolbar({ bounds: guardrail, bar, stage, bars: [away] })).toEqual(placeToolbar({ bounds: guardrail, bar, stage }))
  })

  it('is pinned under the breadcrumb, not under it out of reach, when the selection fills the stage', () => {
    const bounds = { left: -50, top: -40, right: 1200, bottom: 700 }
    expect(placeToolbar({ bounds, bar, stage })).toEqual({ x: 162, y: TOOLBAR_MARGIN, side: 'above' })
    const p = placeToolbar({ bounds, bar, stage, bars: [crumbs, viewBars] })!
    expect(p).toEqual({ x: 162, y: 56, side: 'above' })
    expect(touches(rectOf(p), crumbs)).toBe(false)
  })

  it('is lifted off a bar at the bottom of the stage when it has to go below a tall selection', () => {
    // Everything selected in a fitted view: no room above, and the place below is where the view bars are.
    const bounds = { left: 500, top: 30, right: 900, bottom: 540 }
    const before = placeToolbar({ bounds, bar, stage })!
    expect(before).toEqual({ x: 316, y: 568, side: 'below' })
    expect(touches(rectOf(before), viewBars)).toBe(true)

    const p = placeToolbar({ bounds, bar, stage, bars: [crumbs, viewBars] })!
    expect(p).toEqual({ x: 316, y: 518, side: 'below' })
    expect(touches(rectOf(p), viewBars)).toBe(false)
    expect(p.y + bar.height).toBeLessThanOrEqual(viewBars.top - 6)
  })

  it('does not hop between the two sides along the edge of the breadcrumb', () => {
    const at = (top: number) => ({ left: 150, top, right: 250, bottom: top + 43 })
    const aboveY = (top: number) => top - TOOLBAR_GAP - bar.height
    // 10px clear of the breadcrumb: enough for a bar that is above, or new…
    expect(aboveY(126)).toBe(crumbs.bottom + 10)
    expect(placeToolbar({ bounds: at(126), bar, stage, bars: [crumbs], previous: 'above' })?.side).toBe('above')
    expect(placeToolbar({ bounds: at(126), bar, stage, bars: [crumbs], previous: null })?.side).toBe('above')
    // …but one that went below stays there until the place above is clearly free.
    expect(placeToolbar({ bounds: at(126), bar, stage, bars: [crumbs], previous: 'below' })).toEqual({
      x: TOOLBAR_MARGIN,
      y: 126 + 43 + TOOLBAR_GAP,
      side: 'below',
    })
    expect(placeToolbar({ bounds: at(150), bar, stage, bars: [crumbs], previous: 'below' })?.side).toBe('above')
    // Too close: below, whichever side it was on.
    for (const previous of ['above', 'below', null] as const) {
      expect(placeToolbar({ bounds: at(118), bar, stage, bars: [crumbs], previous })?.side).toBe('below')
    }
  })

  it('passes over a place for a connector that is under another bar, and still keeps off its shapes', () => {
    const narrow = { width: 206, height: 38 }
    // A connector running across under the breadcrumb, between two shapes that are out of the bar's way.
    const left = { left: 20, top: 80, right: 110, bottom: 140 }
    const right = { left: 420, top: 80, right: 510, bottom: 140 }
    const bounds = { left: 110, top: 110, right: 420, bottom: 110 }
    const before = placeToolbar({ bounds, bar: narrow, stage, avoid: [left, right] })!
    expect(before).toEqual({ x: 162, y: 110 - TOOLBAR_GAP - narrow.height, side: 'above' })
    expect(touches(rectOf(before, narrow), crumbs)).toBe(true)

    const p = placeToolbar({ bounds, bar: narrow, stage, avoid: [left, right], bars: [crumbs] })!
    expect(p).toEqual({ x: 162, y: 110 + TOOLBAR_GAP, side: 'below' })
    for (const r of [crumbs, left, right]) expect(touches(rectOf(p, narrow), r)).toBe(false)
  })

  it('keeps off the other bars even when no place is clear of the shapes of a connector', () => {
    const narrow = { width: 206, height: 38 }
    const everywhere = { left: 0, top: 0, right: 932, bottom: 650 }
    const bounds = { left: 100, top: 80, right: 300, bottom: 80 }
    const p = placeToolbar({ bounds, bar: narrow, stage, avoid: [everywhere], bars: [crumbs] })!
    expect(touches(rectOf(p, narrow), crumbs)).toBe(false)
    expect(p).toEqual({ x: 97, y: 80 + TOOLBAR_GAP, side: 'below' })
  })
})

describe('placeToolbar on the stage of the AI factory interface', () => {
  // The stage of a 1280 x 720 window in AI factory, the bar of one selected shape, the open view's card in the
  // top-left corner and the playback bar at the bottom centre.
  const stage = { width: 936, height: 580 }
  const bar = { width: 420, height: 38 }
  const tallCard = { left: 12, top: 12, right: 372, bottom: 312 }
  const lowCard = { left: 12, top: 12, right: 372, bottom: 56 }
  const playback = { left: 168, top: 524, right: 768, bottom: 568 }
  const everything = { left: -50, top: -40, right: 1200, bottom: 700 }
  const rectOf = (p: { x: number; y: number }) => ({ left: p.x, top: p.y, right: p.x + bar.width, bottom: p.y + bar.height })
  /** Nearer than the bar may come to another one. */
  const crowds = (
    a: { left: number; top: number; right: number; bottom: number },
    b: { left: number; top: number; right: number; bottom: number },
  ) => a.left < b.right + 6 && a.right > b.left - 6 && a.top < b.bottom + 6 && a.bottom > b.top - 6

  it('steps aside from a tall card instead of dropping to the middle of the stage', () => {
    // Everything selected: the bar is pinned to the top of the stage, centred, where the card is.
    expect(placeToolbar({ bounds: everything, bar, stage })).toEqual({ x: 258, y: TOOLBAR_MARGIN, side: 'above' })
    // Moving down only, as in Basic, it would land under the card's lower edge, 310px from where it belongs.
    expect(placeToolbar({ bounds: everything, bar, stage, bars: [tallCard, playback] })).toEqual({ x: 258, y: 318, side: 'above' })
    const p = placeToolbar({ bounds: everything, bar, stage, bars: [tallCard, playback], aside: true })!
    expect(p).toEqual({ x: tallCard.right + 6, y: TOOLBAR_MARGIN, side: 'above' })
    expect(crowds(rectOf(p), tallCard)).toBe(false)
  })

  it('steps down past a low card, as past any other bar, when that is the shorter way', () => {
    const basic = placeToolbar({ bounds: everything, bar, stage, bars: [lowCard, playback] })
    expect(basic).toEqual({ x: 258, y: lowCard.bottom + 6, side: 'above' })
    expect(placeToolbar({ bounds: everything, bar, stage, bars: [lowCard, playback], aside: true })).toEqual(basic)
  })

  it('goes beside the card on a stage so low that neither down nor up gets it off the card and the playback bar', () => {
    // The dock is open: what is left of the stage is 250px high, the card takes most of that, the playback bar the rest.
    const low = { width: 936, height: 250 }
    const card = { left: 12, top: 12, right: 372, bottom: 212 }
    const transport = { left: 218, top: 200, right: 718, bottom: 238 }
    const bounds = { left: 300, top: 110, right: 400, bottom: 150 }
    // Up and down alone leave it under the card.
    const stuck = placeToolbar({ bounds, bar, stage: low, bars: [card, transport] })!
    expect(crowds(rectOf(stuck), card)).toBe(true)
    const p = placeToolbar({ bounds, bar, stage: low, bars: [card, transport], aside: true })!
    expect(p).toEqual({ x: card.right + 6, y: 110 - TOOLBAR_GAP - bar.height, side: 'above' })
    for (const other of [card, transport]) expect(crowds(rectOf(p), other)).toBe(false)
  })

  it('finds the gap between a card as tall as the stage lets it be and the bars at the bottom', () => {
    // The 3D view at 1280 x 720, measured in the app: a card of the greatest height, the two view bars, the
    // playback bar, and the bar of one shape, too wide to stand beside the card.
    const room = { width: 932, height: 614 }
    const wide = { width: 608, height: 38 }
    const card = { left: 12, top: 12, right: 354, bottom: 506 }
    const camera = { left: 662, top: 520, right: 920, bottom: 558 }
    const zoom = { left: 662, top: 564, right: 920, bottom: 602 }
    const transport = { left: 12, top: 564, right: 623, bottom: 602 }
    const bars = [card, camera, zoom, transport]
    const bounds = { left: 318, top: 420, right: 418, bottom: 470 }
    const at = (p: { x: number; y: number }) => ({ left: p.x, top: p.y, right: p.x + wide.width, bottom: p.y + wide.height })
    // Down past the card it meets the camera bar, up past that the card again: it ends under the card.
    const stuck = placeToolbar({ bounds, bar: wide, stage: room, bars })!
    expect(stuck).toEqual({ x: 64, y: 476, side: 'above' })
    expect(crowds(at(stuck), card)).toBe(true)
    // Below the card and a little to the left it is clear of all four.
    const p = placeToolbar({ bounds, bar: wide, stage: room, bars, aside: true })!
    expect(p).toEqual({ x: camera.left - 6 - wide.width, y: card.bottom + 6, side: 'above' })
    for (const other of bars) expect(crowds(at(p), other)).toBe(false)
  })

  it('is lifted above the playback bar, which leaves no room beside it, when it has to go below a tall selection', () => {
    const low = { width: 936, height: 300 }
    const transport = { left: 168, top: 250, right: 768, bottom: 288 }
    const bounds = { left: 400, top: 20, right: 500, bottom: 200 }
    expect(placeToolbar({ bounds, bar, stage: low })).toEqual({ x: 240, y: 228, side: 'below' })
    const basic = placeToolbar({ bounds, bar, stage: low, bars: [transport] })!
    expect(basic).toEqual({ x: 240, y: transport.top - 6 - bar.height, side: 'below' })
    expect(placeToolbar({ bounds, bar, stage: low, bars: [transport], aside: true })).toEqual(basic)
  })

  it('takes the nearer side of a bar it steps aside from, and never leaves the stage or lands on another bar', () => {
    const low = { width: 936, height: 120 }
    // A bar on a stage too low to pass it above or below. The selection's bar is 420 wide: only the right of
    // this one has room for it.
    const leftward = { left: 200, top: 8, right: 420, bottom: 112 }
    const onIt = { left: 230, top: 40, right: 280, bottom: 80 }
    expect(placeToolbar({ bounds: onIt, bar, stage: low, bars: [leftward] })).toEqual({ x: 45, y: TOOLBAR_MARGIN, side: 'above' })
    expect(placeToolbar({ bounds: onIt, bar, stage: low, bars: [leftward], aside: true })).toEqual({
      x: leftward.right + 6,
      y: TOOLBAR_MARGIN,
      side: 'above',
    })
    const middle = { left: 300, top: 8, right: 520, bottom: 112 }
    const leftish = { left: 330, top: 40, right: 380, bottom: 80 }
    const narrow = { width: 200, height: 38 }
    // A narrow bar fits on both sides and takes the one nearer to where it was: left for a selection on the left…
    expect(placeToolbar({ bounds: leftish, bar: narrow, stage: low, bars: [middle], aside: true })?.x).toBe(middle.left - 6 - narrow.width)
    // …and right for one on the right.
    const rightish = { left: 450, top: 40, right: 500, bottom: 80 }
    expect(placeToolbar({ bounds: rightish, bar: narrow, stage: low, bars: [middle], aside: true })?.x).toBe(middle.right + 6)
    // With a second bar where it would step to, and no room beyond, it stays where up and down put it.
    const blocker = { left: 530, top: 8, right: 930, bottom: 112 }
    const wide = { width: 320, height: 38 }
    expect(placeToolbar({ bounds: rightish, bar: wide, stage: low, bars: [middle, blocker], aside: true })).toEqual(
      placeToolbar({ bounds: rightish, bar: wide, stage: low, bars: [middle, blocker] }),
    )
  })

  it('says whether a place keeps its distance from the other bars', () => {
    // What the bar asks before it drops its quick fills: is there a clear place for all of it?
    expect(isClearOfBars({ x: tallCard.right + 6, y: 8 }, bar, [tallCard, playback])).toBe(true)
    expect(isClearOfBars({ x: tallCard.right + 5, y: 8 }, bar, [tallCard, playback])).toBe(false)
    expect(isClearOfBars({ x: 258, y: tallCard.bottom + 6 }, bar, [tallCard, playback])).toBe(true)
    expect(isClearOfBars({ x: 258, y: playback.top - 6 - bar.height + 1 }, bar, [tallCard, playback])).toBe(false)
    expect(isClearOfBars({ x: 258, y: 8 }, bar, [])).toBe(true)
    // Every place `placeToolbar` gives with `aside`, when there is a clear one at all, is clear by this measure.
    for (const bounds of [everything, { left: 300, top: 110, right: 400, bottom: 150 }, { left: 20, top: 330, right: 120, bottom: 380 }]) {
      const p = placeToolbar({ bounds, bar, stage, bars: [tallCard, playback], aside: true })!
      expect(isClearOfBars(p, bar, [tallCard, playback])).toBe(true)
    }
  })

  it('moves only up and down unless it is told that it may step aside', () => {
    const bounds = [everything, { left: 300, top: 110, right: 400, bottom: 150 }, { left: 20, top: 330, right: 120, bottom: 380 }]
    for (const b of bounds) {
      for (const previous of ['above', 'below', null] as const) {
        const plain = placeToolbar({ bounds: b, bar, stage, previous })!
        const p = placeToolbar({ bounds: b, bar, stage, previous, bars: [tallCard, playback] })!
        expect(p.x).toBe(plain.x)
        expect(placeToolbar({ bounds: b, bar, stage, previous, bars: [tallCard, playback], aside: false })).toEqual(p)
      }
    }
  })
})

describe('the words for where a connector attaches', () => {
  it('never calls a side Top, Bottom, Left, Right, Above or Below', () => {
    expect(ANCHOR_SIDES.map((s) => s.label)).toEqual([
      'Automatic',
      'North side',
      'East side',
      'South side',
      'West side',
      'Top face',
      'Underside',
    ])
    expect(sideName('n')).toBe('North side')
    expect(sideName('up')).toBe('Top face')
    expect(sideName('down')).toBe('Underside')
    expect(sideName('auto')).toBe('Automatic')
  })

  it('knows which sides an end can be moved along, and what their two ends are called', () => {
    expect((['auto', 'n', 'e', 's', 'w', 'up', 'down'] as const).filter(hasPosition)).toEqual(['n', 'e', 's', 'w'])
    expect(sideEnds('n')).toEqual({ from: 'west', to: 'east' })
    expect(sideEnds('s')).toEqual({ from: 'west', to: 'east' })
    expect(sideEnds('e')).toEqual({ from: 'north', to: 'south' })
    expect(sideEnds('w')).toEqual({ from: 'north', to: 'south' })
  })

  it('says where along a side an end is', () => {
    expect(positionName('n', undefined)).toBe('Middle')
    expect(positionName('n', 0)).toBe('Middle')
    expect(positionName('n', 0.4)).toBe('40% east')
    expect(positionName('s', -0.25)).toBe('25% west')
    expect(positionName('e', 1)).toBe('South end')
    expect(positionName('w', -1)).toBe('North end')
    expect(positionName('n', -1)).toBe('West end')
    expect(positionName('s', 5)).toBe('East end')
    // Where there is no side to be along, no position is claimed, whatever number comes with it.
    expect(positionName('up', 0.4)).toBe('None')
    expect(positionName('down', 0)).toBe('None')
    expect(positionName('down', undefined)).toBe('None')
    expect(positionName('auto', 0.4)).toBe('Automatic')
    expect(positionName('auto', undefined)).toBe('Automatic')
  })
})

function route(id: string, points: Vec3[], samples: Vec3[] = points): RoutedEdge {
  return {
    id,
    points,
    samples,
    length: 1,
    pointAt: () => points[0],
    tangentAt: () => ({ x: 1, y: 0, z: 0 }),
    labelAt: points[0],
    sourceSide: 'e',
    targetSide: 'w',
  }
}

function twoLayerDoc(): ArchDocument {
  const doc = createDocument('Test')
  const upper = createLayer('Upper', 1, 'l_upper')
  doc.layers.push(upper)
  const base = doc.layers[0].id
  const a = createNode({ id: 'a', layerId: base, kind: 'box', x: 0, z: 0, size: { width: 100, depth: 60, height: 30 } })
  const b = createNode({ id: 'b', layerId: upper.id, kind: 'box', x: 300, z: 0, size: { width: 100, depth: 60, height: 30 }, lift: 10 })
  const t = createNode({ id: 't', layerId: base, kind: 'text', x: 0, z: 200 })
  for (const n of [a, b, t]) doc.nodes[n.id] = n
  const e = createEdge({ id: 'e', source: 'a', target: 'b' })
  doc.edges[e.id] = e
  return doc
}

describe('selectionWorldPoints', () => {
  it('uses the top-face and base corners of shapes', () => {
    const doc = twoLayerDoc()
    const points = selectionWorldPoints(doc, ['a'], [], new Map())
    expect(points).toHaveLength(8)
    expect(points.filter((p) => p.y === 30)).toHaveLength(4)
    expect(points.filter((p) => p.y === 0)).toHaveLength(4)
    expect(Math.min(...points.map((p) => p.x))).toBe(-50)
    expect(Math.max(...points.map((p) => p.z))).toBe(30)
  })

  it('accounts for layer elevation and lift', () => {
    const doc = twoLayerDoc()
    const points = selectionWorldPoints(doc, ['b'], [], new Map())
    const spacing = doc.settings.layerSpacing
    expect(new Set(points.map((p) => p.y))).toEqual(new Set([spacing + 10, spacing + 40]))
  })

  it('gives flat shapes one ring of corners', () => {
    const doc = twoLayerDoc()
    expect(selectionWorldPoints(doc, ['t'], [], new Map())).toHaveLength(4)
  })

  it('counts the name lying under a selected shape as part of it', () => {
    const doc = twoLayerDoc()
    const person = createNode({ id: 'p', layerId: doc.layers[0].id, kind: 'person', x: 0, z: 300, label: 'Site reliability engineer on call', lift: 12 })
    doc.nodes.p = person
    const block = captionBlock(person)!
    const points = selectionWorldPoints(doc, ['p'], [], new Map())
    // As far south as the name reaches, so a bar that goes below the shape goes below its name, not across it…
    expect(Math.max(...points.map((p) => p.z))).toBeCloseTo(300 + person.size.depth / 2 + block.gap + block.depth, 6)
    // …and as wide as the name, which is wider than the icon it belongs to.
    expect(block.width).toBeGreaterThan(person.size.width)
    expect(Math.min(...points.map((p) => p.x))).toBeCloseTo(-block.width / 2, 6)
    expect(Math.max(...points.map((p) => p.x))).toBeCloseTo(block.width / 2, 6)
    // The name lies on the sheet the shape stands on; nothing is added above the shape.
    expect(Math.min(...points.map((p) => p.y))).toBe(12)
    expect(Math.min(...points.map((p) => p.z))).toBe(300 - person.size.depth / 2)
    // A shape that carries its name on itself is its box and no more.
    expect(selectionWorldPoints(doc, ['a'], [], new Map())).toHaveLength(8)
  })

  it('skips shapes and connectors on hidden layers', () => {
    const doc = twoLayerDoc()
    doc.layers[1].visible = false
    const routes = new Map([['e', route('e', [{ x: 0, y: 0, z: 0 }, { x: 300, y: 250, z: 0 }])]])
    expect(selectionWorldPoints(doc, ['b'], ['e'], routes)).toHaveLength(0)
  })

  it('samples long connector paths sparsely but keeps both ends and every corner', () => {
    const doc = twoLayerDoc()
    const samples: Vec3[] = Array.from({ length: 501 }, (_, i) => ({ x: i, y: 0, z: Math.sin(i / 20) * 40 }))
    const corners: Vec3[] = [samples[0], { x: 250, y: 0, z: 99 }, samples[500]]
    const points = selectionWorldPoints(doc, [], ['e'], new Map([['e', route('e', corners, samples)]]))
    expect(points.length).toBeLessThan(40)
    expect(points).toContainEqual(samples[0])
    expect(points).toContainEqual(samples[500])
    expect(points).toContainEqual(corners[1])
  })

  it('ignores ids that no longer exist', () => {
    const doc = twoLayerDoc()
    expect(selectionWorldPoints(doc, ['gone'], ['gone'], new Map())).toEqual([])
  })

  it('stands a very large selection in for by the corners of its box', () => {
    const doc = twoLayerDoc()
    const ids: string[] = []
    for (let i = 0; i < 60; i++) {
      const node = createNode({ id: `m${i}`, layerId: doc.layers[0].id, kind: 'box', x: i * 200, z: (i % 6) * 100, size: { width: 100, depth: 60, height: 30 } })
      doc.nodes[node.id] = node
      ids.push(node.id)
    }
    const points = selectionWorldPoints(doc, ids, [], new Map())
    expect(points).toHaveLength(8)
    const xs = points.map((p) => p.x)
    const ys = points.map((p) => p.y)
    const zs = points.map((p) => p.z)
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([-50, 59 * 200 + 50])
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([0, 30])
    expect([Math.min(...zs), Math.max(...zs)]).toEqual([-30, 530])
  })
})

describe('endShapeBoxes', () => {
  it('gives the boxes of the shapes a selected connector runs between', () => {
    const doc = twoLayerDoc()
    const boxes = endShapeBoxes(doc, [], ['e'])
    expect(boxes).toHaveLength(2)
    // A box with height: four corners at its top and four at its base.
    expect(boxes[0]).toHaveLength(8)
    expect(Math.min(...boxes[0].map((p) => p.x))).toBe(-50)
    expect(Math.max(...boxes[0].map((p) => p.x))).toBe(50)
  })

  it('has nothing to keep off when shapes are selected too, or when their layer is hidden', () => {
    const doc = twoLayerDoc()
    expect(endShapeBoxes(doc, ['a'], ['e'])).toEqual([])
    expect(endShapeBoxes(doc, [], [])).toEqual([])
    doc.layers[1].visible = false
    expect(endShapeBoxes(doc, [], ['e'])).toHaveLength(1)
  })

  /** A person 300 south of shape `a`, joined to it: a shape whose name lies under it. */
  function withPerson(label: string, rotation = 0): { doc: ArchDocument; person: NodeItem } {
    const doc = twoLayerDoc()
    const person = createNode({ id: 'p', layerId: doc.layers[0].id, kind: 'person', x: 0, z: 300, label, rotation, lift: 12 })
    doc.nodes.p = person
    doc.edges.ap = createEdge({ id: 'ap', source: 'a', target: 'p' })
    return { doc, person }
  }
  const span = (points: readonly Vec3[], axis: 'x' | 'z') => {
    const along = points.map((p) => p[axis])
    return [Math.min(...along), Math.max(...along)]
  }

  it('keeps off the name under a shape as well: a box of its own, where the scene draws the name', () => {
    const { doc, person } = withPerson('Site reliability engineer on call')
    const boxes = endShapeBoxes(doc, [], ['ap'])
    // The box of `a`, the box of the person, the person's name.
    expect(boxes).toHaveLength(3)
    const name = boxes[2]
    expect(name).toHaveLength(4)
    const block = captionBlock(person)!
    // The name is wider than the icon it belongs to, which is why the shape's box alone did not cover it.
    expect(block.width).toBeGreaterThan(person.size.width)
    const [west, east] = span(name, 'x')
    expect(west).toBeCloseTo(-block.width / 2, 6)
    expect(east).toBeCloseTo(block.width / 2, 6)
    const [north, south] = span(name, 'z')
    expect(north).toBeCloseTo(300 + person.size.depth / 2 + block.gap, 6)
    expect(south).toBeCloseTo(300 + person.size.depth / 2 + block.gap + block.depth, 6)
    // It lies on the sheet the shape stands on (here lifted 12 off its layer).
    expect(new Set(name.map((p) => p.y))).toEqual(new Set([12]))
  })

  it('keeps off the name of a rotated shape where it lies: level, under the south of the stage', () => {
    const { doc, person } = withPerson('On call', 90)
    const name = endShapeBoxes(doc, [], ['ap'])[2]
    const room = nameOnStage(person)!
    const [west, east] = span(name, 'x')
    expect(west).toBeCloseTo(person.position.x - room.halfWidth, 6)
    expect(east).toBeCloseTo(person.position.x + room.halfWidth, 6)
    const [north, south] = span(name, 'z')
    expect(north).toBeCloseTo(person.position.z + room.top, 6)
    expect(south).toBeCloseTo(person.position.z + room.bottom, 6)
  })

  it('measures the name of a picture from where the picture ends, as the scene does', () => {
    const doc = twoLayerDoc()
    // Artwork twice as wide as it is deep, fitted into a square shape: it stops short of the shape's south edge.
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50">' +
      '<rect width="100" height="50" fill="#2fc55e" data-role="body"/></svg>'
    const size = { width: 100, depth: 100, height: 20 }
    const picture = createNode({ id: 'pic', layerId: doc.layers[0].id, kind: 'art', x: 0, z: 300, label: 'Build', artSvg: svg, size })
    doc.nodes.pic = picture
    doc.edges.apic = createEdge({ id: 'apic', source: 'a', target: 'pic' })
    const footprintSouth = Math.max(...nodeFootprint(picture).map((p) => p.z))
    expect(footprintSouth).toBeLessThan(picture.size.depth / 2)
    const block = captionBlock(picture)!
    const name = endShapeBoxes(doc, [], ['apic'])[2]
    expect(span(name, 'z')[0]).toBeCloseTo(300 + footprintSouth + block.gap, 6)
    // Which is the place the scene puts it: CAPTION_GAP south of the shape's own box.
    expect(span(name, 'z')[0]).toBeCloseTo(300 + picture.size.depth / 2 + CAPTION_GAP, 6)
  })

  it('has no box for a name that is on the shape, or for a shape under which nothing is written', () => {
    // Boxes carry their names on their faces.
    const doc = twoLayerDoc()
    doc.nodes.a.label = 'Gateway'
    doc.nodes.b.label = 'Orders'
    expect(endShapeBoxes(doc, [], ['e'])).toHaveLength(2)
    expect(endShapeBoxes(withPerson('').doc, [], ['ap'])).toHaveLength(2)
    expect(endShapeBoxes(withPerson('  \n ').doc, [], ['ap'])).toHaveLength(2)
  })
})

describe('screenBounds', () => {
  const flat: Projector = (p) => ({ x: p.x, y: p.z, behind: false })

  it('bounds the projected points', () => {
    const rect = screenBounds(
      [
        { x: 10, y: 0, z: 5 },
        { x: -4, y: 0, z: 40 },
        { x: 30, y: 0, z: -2 },
      ],
      flat,
    )
    expect(rect).toEqual({ left: -4, right: 30, top: -2, bottom: 40 })
  })

  it('ignores points behind the camera and returns null when nothing is visible', () => {
    const half: Projector = (p) => ({ x: p.x, y: p.z, behind: p.x < 0 })
    expect(screenBounds([{ x: -100, y: 0, z: 0 }, { x: 5, y: 0, z: 7 }], half)).toEqual({ left: 5, right: 5, top: 7, bottom: 7 })
    expect(screenBounds([{ x: -100, y: 0, z: 0 }], half)).toBeNull()
    expect(screenBounds([{ x: 1, y: 0, z: 1 }], () => null)).toBeNull()
    expect(screenBounds([{ x: 1, y: 0, z: 1 }], () => ({ x: Number.NaN, y: 0, behind: false }))).toBeNull()
  })
})

describe('raisedOnScreen', () => {
  // A camera looking along −Z from the side: x → screen x, y → screen up, at `scale` pixels per world unit.
  const side = (scale: number): Projector => (p) => ({ x: p.x * scale, y: -p.y * scale, behind: false })
  const right = { x: 1, y: 0, z: 0 }

  it('finds the tip a fixed number of pixels above a point, whatever the zoom', () => {
    expect(raisedOnScreen({ x: 10, y: 20, z: 0 }, 74, right, side(1))).toEqual({ x: 10, y: -94 })
    const zoomedOut = raisedOnScreen({ x: 10, y: 20, z: 0 }, 74, right, side(0.25))
    expect(zoomedOut?.x).toBeCloseTo(2.5, 6)
    expect(zoomedOut?.y).toBeCloseTo(-5 - 74, 6)
  })

  it('shortens with the view: seen from straight above the tip is on the foot', () => {
    const above: Projector = (p) => ({ x: p.x, y: p.z, behind: false })
    expect(raisedOnScreen({ x: 3, y: 0, z: 4 }, 74, right, above)).toEqual({ x: 3, y: 4 })
  })

  it('moves the foot sideways by a number of pixels first, whatever the zoom', () => {
    // Seen from the side, one world unit is `scale` pixels: 24 px west of the anchor is 24 px to the left.
    for (const scale of [0.5, 2, 8]) {
      const tip = raisedOnScreen({ x: 10, y: 5, z: 0 }, 56, { x: 1, y: 0, z: 0 }, side(scale), { x: -24, z: 24 })
      const plain = raisedOnScreen({ x: 10, y: 5, z: 0 }, 56, { x: 1, y: 0, z: 0 }, side(scale))
      expect(tip!.x).toBeCloseTo(plain!.x - 24, 6)
      expect(tip!.y).toBeCloseTo(plain!.y, 6)
    }
  })

  it('is null when the point cannot be seen', () => {
    expect(raisedOnScreen({ x: 0, y: 0, z: 0 }, 74, right, () => null)).toBeNull()
    expect(raisedOnScreen({ x: 0, y: 0, z: 0 }, 74, right, (p) => ({ x: p.x, y: p.y, behind: true }))).toBeNull()
    // A degenerate projection (everything lands on one pixel) gives no scale to work with.
    expect(raisedOnScreen({ x: 0, y: 0, z: 0 }, 74, right, () => ({ x: 5, y: 5, behind: false }))).toBeNull()
  })
})

/* ------------------------------------------------------------------ arrange */

function row() {
  const layer = 'l'
  return [
    createNode({ id: 'a', layerId: layer, kind: 'box', x: 0, z: 0, size: { width: 100, depth: 40 } }),
    createNode({ id: 'b', layerId: layer, kind: 'box', x: 130, z: 60, size: { width: 60, depth: 80 } }),
    createNode({ id: 'c', layerId: layer, kind: 'box', x: 400, z: -30, size: { width: 40, depth: 20 } }),
  ]
}

describe('arrangePositions', () => {
  it('aligns left edges', () => {
    const moves = arrangePositions(row(), 'alignLeft')
    expect(moves.has('a')).toBe(false)
    expect(moves.get('b')).toEqual({ x: -20, z: 60 })
    expect(moves.get('c')).toEqual({ x: -30, z: -30 })
  })

  it('aligns right, top and bottom edges', () => {
    expect(arrangePositions(row(), 'alignRight').get('a')).toEqual({ x: 370, z: 0 })
    expect(arrangePositions(row(), 'alignTop').get('b')).toEqual({ x: 130, z: 0 })
    expect(arrangePositions(row(), 'alignBottom').get('a')).toEqual({ x: 0, z: 80 })
  })

  it('aligns centres on the middle of the selection', () => {
    const x = arrangePositions(row(), 'alignCenterX')
    for (const id of ['a', 'b', 'c']) expect(x.get(id)?.x).toBe(185)
    const z = arrangePositions(row(), 'alignCenterZ')
    for (const id of ['a', 'b', 'c']) expect(z.get(id)?.z).toBe(30)
  })

  it('distributes with equal gaps, leaving the outer shapes where they are', () => {
    const moves = arrangePositions(row(), 'distributeX')
    expect(moves.has('a')).toBe(false)
    expect(moves.has('c')).toBe(false)
    // span −50..420 = 470, shapes take 200, two gaps of 135: b spans 185..245
    expect(moves.get('b')).toEqual({ x: 215, z: 60 })
  })

  it('uses the rotated footprint', () => {
    const [a, b] = row()
    b.rotation = 90
    // b is 60 × 80, so on its side it spans 80 along X: left edge at 130 − 40 = 90
    expect(arrangePositions([a, b], 'alignLeft').get('b')?.x).toBeCloseTo(-10, 6)
  })

  it('needs two shapes to align and three to distribute', () => {
    const [a, b] = row()
    expect(arrangePositions([a], 'alignLeft').size).toBe(0)
    expect(arrangePositions([a, b], 'distributeX').size).toBe(0)
  })
})

/* --------------------------------------------------------------- data flow */

describe('flowPart', () => {
  function chain(): ArchDocument {
    const doc = createDocument('Flow')
    const layer = doc.layers[0].id
    ;['a', 'b', 'c', 'lonely'].forEach((id, i) => {
      doc.nodes[id] = createNode({ id, layerId: layer, x: i * 300 })
    })
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
    doc.edges.bc = createEdge({ id: 'bc', source: 'b', target: 'c' })
    return doc
  }

  it('resolves the automatic role from the connectors', () => {
    const doc = chain()
    expect(flowPart(doc, 'a')).toBe('source')
    expect(flowPart(doc, 'b')).toBe('process')
    expect(flowPart(doc, 'c')).toBe('sink')
    expect(flowPart(doc, 'lonely')).toBe('idle')
    expect(flowPart(doc, 'gone')).toBe('idle')
  })

  it('ignores connectors that do not carry data', () => {
    const doc = chain()
    doc.edges.ab.flow = { enabled: false }
    expect(flowPart(doc, 'a')).toBe('idle')
    expect(flowPart(doc, 'b')).toBe('source')
  })

  it('keeps an explicit role', () => {
    const doc = chain()
    doc.nodes.b.sim = { role: 'sink' }
    expect(flowPart(doc, 'b')).toBe('sink')
  })

  it('agrees with the simulation about closed loops: one shape starts them', () => {
    const doc = chain()
    doc.edges.ca = createEdge({ id: 'ca', source: 'c', target: 'a' })
    const parts = ['a', 'b', 'c'].map((id) => flowPart(doc, id))
    expect(parts.filter((p) => p === 'source')).toHaveLength(1)
    expect(parts.filter((p) => p === 'process')).toHaveLength(2)
  })

  it('has a sentence for every part', () => {
    for (const part of ['source', 'process', 'sink', 'idle'] as const) {
      expect(describeFlowPart(part).length).toBeGreaterThan(10)
    }
  })
})
