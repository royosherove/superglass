// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import type { DashStyle } from '../../model/types'
import { EdgeLine } from './EdgeLine'
import type { EdgeFade } from './fade'
import { dashPattern, MIN_LINE_PX } from './look'
import { MARCH_SPEED, marchedMs, marchStep } from './march'
import { madeStage } from './marchTestkit'
import type { MadeStage } from './marchTestkit'

/**
 * Where the dashes of a line begin on a frame: where its drawing lays them, less what the march has travelled
 * for a line that is told to travel (march.ts). The real component on a stage with no graphics card behind it.
 */

const FADE: EdgeFade = { layers: { source: 'l', target: 'l' }, opacity: 1, emphasis: () => 1 }
const WIDTH = 2.5
/** An offset of its own, as a connector has of which one end is shown. */
const OWN = 7.25

let stage: MadeStage

interface Given {
  dash: DashStyle
  travels?: boolean
  offset?: number
  length?: number
}

/** One straight line on a stage whose frames are asked as `loop` says; what its material holds after a frame. */
function drawn(loop: 'demand' | 'never', { dash, travels, offset, length = 100 }: Given) {
  stage = madeStage(loop)
  stage.draw(
    <EdgeLine
      segments={[
        { x: 0, y: 0, z: 0 },
        { x: length, y: 0, z: 0 },
      ]}
      color="#f5f7fb"
      width={WIDTH}
      dash={dashPattern(dash, WIDTH, length)}
      anchor={{ x: 0, y: 0, z: 0 }}
      depthBias={-2}
      fade={FADE}
      glow={() => 0}
      glowColor={null}
      halo={null}
      tint={() => null}
      haloTint={() => null}
      least={MIN_LINE_PX}
      dashOffset={offset}
      travels={travels}
    />,
  )
  stage.frame()
  return stage.lines()[0].material
}

/** How far a line of this material has travelled into its pattern, by the sum and the speed. */
const travelled = (material: { dashSize: number; gapSize: number }): number => ((marchedMs() * MARCH_SPEED) / 1000) % (material.dashSize + material.gapSize)

afterEach(() => stage.end())

describe('where the dashes of a line begin', () => {
  it.each([0, OWN])('a line that is not told to travel begins at %s, whatever was marched', (offset) => {
    marchStep(37)
    const material = drawn('demand', { dash: 'dashed', offset })
    expect(Object.is(material.dashOffset, offset)).toBe(true)
    marchStep(41)
    stage.frame()
    expect(Object.is(material.dashOffset, offset)).toBe(true)
  })

  it.each(['dashed', 'dotted'] as const)('a %s line that travels begins further back by what was marched', (dash) => {
    marchStep(37)
    const material = drawn('demand', { dash, travels: true, offset: OWN })
    expect(travelled(material)).toBeGreaterThan(0)
    expect(material.dashOffset).toBe(OWN - travelled(material))
    const before = material.dashOffset
    marchStep(10)
    stage.frame()
    expect(material.dashOffset).toBe(OWN - travelled(material))
    // Ten milliseconds further on: a fifth of a unit, or that less one dash and gap.
    const period = material.dashSize + material.gapSize
    expect((((before - material.dashOffset) % period) + period) % period).toBeCloseTo((10 * MARCH_SPEED) / 1000, 9)
  })

  it.each([0, OWN])('in a picture a line that travels begins at %s, whatever was marched', (offset) => {
    marchStep(37)
    const material = drawn('never', { dash: 'dashed', travels: true, offset })
    expect(Object.is(material.dashOffset, offset)).toBe(true)
  })

  it('a solid line that is told to travel is written no offset', () => {
    marchStep(37)
    const material = drawn('demand', { dash: 'solid', travels: true })
    material.dashOffset = 99
    stage.frame()
    expect(material.dashOffset).toBe(99)
  })

  it('a line with no length to speak of that travels begins at a finite place', () => {
    marchStep(37)
    const material = drawn('demand', { dash: 'dashed', travels: true, length: 1e-9 })
    expect(Number.isFinite(material.dashOffset)).toBe(true)
    expect(Math.abs(material.dashOffset)).toBeLessThan(material.dashSize + material.gapSize)
  })
})
