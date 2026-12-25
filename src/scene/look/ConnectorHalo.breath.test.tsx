// @vitest-environment jsdom
import { act } from 'react'
import { Color as ThreeColor } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOTS_UP_TO } from '../../hoverFlow/large'
import { CONNECTOR_HALO, HALO_SHARE_WHILE_LIT } from '../../look/glow'
import { BREATH_LOW, BREATH_MS, breathShare } from '../../look/haloBreath'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import type { EdgeFade } from '../edges/fade'
import type { EdgeLineObject } from '../edges/lineMaterial'
import { leastLinePx } from '../edges/look'
import { marchedMs, marchStep } from '../edges/march'
import { madeStage } from '../edges/marchTestkit'
import type { MadeStage } from '../edges/marchTestkit'
import { ConnectorHalo } from './ConnectorHalo'
import { onScreen, seeThrough } from './haloTestkit'
import { CONNECTOR_HALO_NAME } from './names'

/**
 * The breath of the standing halo of a connector: the real component on a stage with no graphics card behind
 * it, whose frames are asked for as the app's are or stepped by hand as a picture's. The sum of the march has no
 * way back, so a row steps it on to the place of a breath that it asks for and reckons from there.
 */

/** Whether something else is lit on the stage this frame. */
const lit = vi.hoisted(() => ({ other: false }))
/** How often the connectors of a drawing were counted. */
const counted = vi.hoisted(() => ({ times: 0 }))

vi.mock('./standing', () => ({ otherLightOnStage: () => lit.other }))

vi.mock('../../hoverFlow/large', async (original) => {
  const real = await original<typeof import('../../hoverFlow/large')>()
  return {
    ...real,
    isLargeDrawing: (doc: Parameters<typeof real.isLargeDrawing>[0]) => {
      counted.times++
      return real.isLargeDrawing(doc)
    },
  }
})

const NIGHT = '#0f2440'
const INK = '#f5f7fb'
const WIDTH = 2.5
const GLOW = 0.8
const WAY = [
  { x: 0, y: 0, z: 0 },
  { x: 100, y: 0, z: 0 },
]
const FADE: EdgeFade = { layers: { source: 'l', target: 'l' }, opacity: 1, emphasis: () => 1 }

let stage: MadeStage

/** The halo on a stage whose frames are asked for or stepped by hand, told to breathe or not, after one frame. */
function mount(breathes: boolean, frames: 'demand' | 'never' = 'demand'): void {
  stage = madeStage(frames)
  stage.state().scene.background = new ThreeColor(NIGHT)
  draw(breathes)
}

function draw(breathes: boolean): void {
  stage.draw(<ConnectorHalo style={{ glow: GLOW }} way={WAY} color={INK} width={WIDTH} least={leastLinePx(WIDTH, false)} anchor={{ x: 50, y: 0, z: 0 }} fade={FADE} tint={() => null} breathes={breathes} />)
  stage.frame()
}

/** What the bands are painted with after one more frame. */
function painted(): number[][] {
  stage.frame()
  return stage
    .lines()
    .filter((line) => (line as unknown as { name: string }).name === CONNECTOR_HALO_NAME)
    .map((band: EdgeLineObject) => onScreen(band.material.color))
}

/** What the bands of a halo of this share of its standing strength are painted with. */
const bandsAt = (share: number): number[][] => CONNECTOR_HALO.bands.map((band) => seeThrough(INK, NIGHT, GLOW * share * CONNECTOR_HALO.strength * band.share))

/** Steps the sum on to `part` of a breath: 0 is the beginning of the next breath, 0.5 its lowest. */
function stepTo(part: number): void {
  const into = marchedMs() % BREATH_MS
  let left = (part * BREATH_MS - into + BREATH_MS) % BREATH_MS
  // A step travels a slow frame at the most.
  while (left > 0) {
    const before = marchedMs()
    marchStep(Math.min(left, 40))
    left -= marchedMs() - before
  }
}

/** A drawing of this many connectors, open in the app. */
function open(connectors: number): ArchDocument {
  const doc = createDocument('breath')
  doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: doc.layers[0].id })
  doc.nodes.b = createNode({ id: 'b', x: 600, z: 0, layerId: doc.layers[0].id })
  for (let at = 0; at < connectors; at++) doc.edges[`line${at}`] = createEdge({ id: `line${at}`, source: 'a', target: 'b' })
  act(() => useDoc.getState().setDocument(doc))
  return doc
}

beforeEach(() => {
  lit.other = false
  open(1)
})

afterEach(() => stage.end())

describe('the halo of a connector that is told to breathe', () => {
  it('is painted as it stands where no step was ever taken, and again after a whole breath', () => {
    expect(marchedMs()).toBe(0)
    mount(true)
    expect(painted()).toEqual(bandsAt(1))
    stepTo(0.5)
    stepTo(0)
    expect(marchedMs()).toBe(BREATH_MS)
    expect(painted()).toEqual(bandsAt(1))
  })

  it('is painted at the low share of what it shows at half a breath, and never stronger than it stands', () => {
    mount(true)
    stepTo(0.5)
    expect(breathShare(marchedMs())).toBeCloseTo(BREATH_LOW, 9)
    expect(painted()).toEqual(bandsAt(BREATH_LOW))
    expect(painted()).not.toEqual(bandsAt(1))
    stepTo(0.25)
    expect(painted()).toEqual(bandsAt(breathShare(marchedMs())))
  })

  it('is painted the same at every sum where it is not told', () => {
    mount(false)
    for (const part of [0.5, 0.75, 0, 0.25]) {
      stepTo(part)
      expect(painted()).toEqual(bandsAt(1))
    }
  })

  it('holds both shares while something else is lit', () => {
    mount(true)
    stepTo(0.5)
    lit.other = true
    expect(painted()).toEqual(bandsAt(HALO_SHARE_WHILE_LIT * BREATH_LOW))
    lit.other = false
    expect(painted()).toEqual(bandsAt(BREATH_LOW))
  })

  it('is whole in the next frame at any sum when the word is taken off, and asks that frame', () => {
    mount(true)
    stepTo(0.5)
    expect(painted()).toEqual(bandsAt(BREATH_LOW))
    const asked = stage.asked()
    draw(false)
    expect(stage.asked()).toBeGreaterThan(asked)
    expect(painted()).toEqual(bandsAt(1))
  })

  it('is painted whole at every sum on a stage whose frames are stepped by hand, as a picture is made, and goes on after from where it stood', () => {
    mount(true)
    stepTo(0.5)
    const stood = marchedMs()
    expect(painted()).toEqual(bandsAt(BREATH_LOW))
    stage.end()
    mount(true, 'never')
    for (const part of [0.5, 0.25, 0.75]) {
      stepTo(part)
      expect(painted()).toEqual(bandsAt(1))
    }
    stepTo(0.5)
    stage.end()
    mount(true)
    expect(marchedMs() % BREATH_MS).toBe(stood % BREATH_MS)
    expect(painted()).toEqual(bandsAt(BREATH_LOW))
  })

  it(`is painted at the low share in a drawing of ${DOTS_UP_TO} connectors and whole in one of ${DOTS_UP_TO + 1}, where no step is taken`, () => {
    stepTo(0.5)
    open(DOTS_UP_TO)
    mount(true)
    expect(painted()).toEqual(bandsAt(BREATH_LOW))
    open(DOTS_UP_TO + 1)
    expect(painted()).toEqual(bandsAt(1))
    open(DOTS_UP_TO)
    expect(painted()).toEqual(bandsAt(BREATH_LOW))
  })

  it('counts the connectors of the open drawing once for a change of them and not once for a frame', () => {
    stepTo(0.5)
    mount(true)
    open(DOTS_UP_TO + 1)
    painted()
    const before = counted.times
    for (let frame = 0; frame < 100; frame++) stage.frame()
    expect(counted.times).toBe(before)
    open(3)
    for (let frame = 0; frame < 100; frame++) stage.frame()
    expect(counted.times).toBe(before + 1)
  })
})
