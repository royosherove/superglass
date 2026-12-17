// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CONNECTOR_HALO, CONNECTOR_HALO_WIDTHS, HALO_SHARE_WHILE_LIT } from '../../look/glow'
import type { Color } from '../../model/types'
import { FADED_ORDER } from '../edges/fade'
import type { EdgeFade } from '../edges/fade'
import type { EdgeLineObject } from '../edges/lineMaterial'
import { MIN_LINE_PX, leastLinePx } from '../edges/look'
import { worldPerPixel } from '../edges/screen'
import { ConnectorHalo } from './ConnectorHalo'
import { bareStage, onScreen, seeThrough } from './haloTestkit'
import type { BareStage } from './haloTestkit'
import { CONNECTOR_HALO_NAME } from './names'

/**
 * The standing halo of a connector whose style says glow: the real component in a scene with no graphics card
 * behind it. What is checked is what its bands are painted with on a frame and how wide they are on the screen;
 * how that looks is checked against the running app.
 */

/** Whether something else is lit on the stage this frame. */
const lit = vi.hoisted(() => ({ other: false }))

vi.mock('./standing', () => ({ otherLightOnStage: () => lit.other }))

const NIGHT = '#0f2440'
const DAY = '#f3f5f9'
const INK = '#f5f7fb'
const DARK = '#1b2430'
const WIDTH = 2.5
const WAY = [
  { x: 0, y: 0, z: 0 },
  { x: 100, y: 0, z: 0 },
]
const ANCHOR = { x: 50, y: 0, z: 0 }

let stage: BareStage
let emphasis = 1
let tint: Color | null = null

function mount(glow: number | undefined, color: Color = INK, background: Color | null = NIGHT): void {
  const fade: EdgeFade = { layers: { source: 'l', target: 'l' }, opacity: 1, emphasis: () => emphasis }
  stage = bareStage(background)
  stage.render(<ConnectorHalo style={{ glow }} way={WAY} color={color} width={WIDTH} least={leastLinePx(WIDTH, false)} anchor={ANCHOR} fade={fade} tint={() => tint} />)
}

function bands(): EdgeLineObject[] {
  return stage.named<EdgeLineObject & import('three').Object3D>(CONNECTOR_HALO_NAME)
}

function pixel(): number {
  return worldPerPixel(stage.state().camera, stage.state().size.height, ANCHOR)
}

beforeEach(() => {
  emphasis = 1
  tint = null
  lit.other = false
})

afterEach(() => stage.end())

describe('the halo of a connector that glows', () => {
  it('is its bands under the halo of a run, each in the colour of the connector seen through by its share', () => {
    mount(0.8)
    const drawn = bands()
    expect(drawn).toHaveLength(CONNECTOR_HALO.bands.length)
    drawn.forEach((band, index) => {
      expect(band.visible).toBe(true)
      expect(band.renderOrder).toBeLessThan(FADED_ORDER.halo)
      expect(band.material.depthWrite).toBe(false)
      expect(onScreen(band.material.color)).toEqual(seeThrough(INK, NIGHT, 0.8 * CONNECTOR_HALO.strength * CONNECTOR_HALO.bands[index].share))
    })
  })

  it('is stronger where the style says a higher number', () => {
    mount(0.3)
    const faint = onScreen(bands()[0].material.color)
    stage.end()
    mount(1)
    const strong = onScreen(bands()[0].material.color)
    expect(strong[0]).toBeGreaterThan(faint[0])
    expect(faint).not.toEqual(onScreen(NIGHT))
  })

  it('is as many widths of its line as each band says', () => {
    mount(0.8)
    bands().forEach((band, index) => expect(band.material.linewidth).toBeCloseTo(WIDTH * CONNECTOR_HALO.bands[index].widths, 6))
  })

  it.each([1, 0.4, 0.05, 0.004])('is never wider on the screen than four widths of its line as drawn, zoomed to %s', (zoom) => {
    mount(1)
    stage.zoom(zoom)
    const line = Math.max(WIDTH / pixel(), MIN_LINE_PX)
    for (const band of bands()) {
      expect(band.visible).toBe(true)
      expect(band.material.linewidth / pixel()).toBeLessThanOrEqual(line * CONNECTOR_HALO_WIDTHS + 1e-6)
    }
  })

  it('is as faint as its line, and gone with it', () => {
    mount(0.8)
    emphasis = 0.25
    stage.frame()
    expect(onScreen(bands()[0].material.color)).toEqual(seeThrough(INK, NIGHT, 0.8 * 0.25 * CONNECTOR_HALO.strength))
    emphasis = 0
    stage.frame()
    expect(bands().map((band) => band.visible)).toEqual([false, false])
  })

  it('is drawn lower while something else is lit, and whole again after', () => {
    mount(0.8)
    lit.other = true
    stage.frame()
    expect(onScreen(bands()[0].material.color)).toEqual(seeThrough(INK, NIGHT, 0.8 * HALO_SHARE_WHILE_LIT * CONNECTOR_HALO.strength))
    lit.other = false
    stage.frame()
    expect(onScreen(bands()[0].material.color)).toEqual(seeThrough(INK, NIGHT, 0.8 * CONNECTOR_HALO.strength))
  })

  it('is in the colour that a lens gives the connector', () => {
    mount(0.8)
    tint = '#ff8800'
    stage.frame()
    expect(onScreen(bands()[0].material.color)).toEqual(seeThrough('#ff8800', NIGHT, 0.8 * CONNECTOR_HALO.strength))
  })

  it('darkens a light background for a connector in dark ink', () => {
    mount(0.8, DARK, DAY)
    expect(onScreen(bands()[0].material.color)).toEqual(seeThrough(DARK, DAY, 0.8 * CONNECTOR_HALO.strength))
  })

  it('is not drawn with no background behind the scene', () => {
    mount(0.8, INK, null)
    expect(bands().map((band) => band.visible)).toEqual([false, false])
  })

  it('is not drawn for a style with no glow', () => {
    mount(undefined)
    expect(bands().map((band) => band.visible)).toEqual([false, false])
  })

  it('takes no pointer', () => {
    mount(0.8)
    for (const band of bands()) expect(band.raycast.call(band, undefined as never, [])).toBeNull()
  })
})
