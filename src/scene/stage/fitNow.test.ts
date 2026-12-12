import { describe, expect, it, vi } from 'vitest'
import { TOOLS_BAND } from '../../stageRoom'
import type { Declared } from '../../stageRoom'
import { PHASES_BAR, PIN_ROOM } from '../../stageRoom/testkit'
import { phasesFixture } from '../../model/phasesFixture'
import { bandAtFoot, fitInRoom, shapesFramedAlone } from './fitNow'

const told = vi.hoisted(() => ({ things: null as readonly unknown[] | null }))
vi.mock('../stageRoom/room', () => ({ room: { last: () => (told.things ? { input: { things: told.things }, places: new Map() } : null) } }))

/* What the camera rig frames into: the sum of the stage's room where a declared thing says so, else the free part as it is. */

const STAGE = { width: 1440, height: 720 }
const FREE = { x: 300, y: 0, width: 1140, height: 674 }
const says = (things: readonly Declared[] | null) => {
  told.things = things
}

describe('what a framing goes into', () => {
  it('is the free part itself while nothing is declared to the room, and the whole stage stays the whole stage', () => {
    says(null)
    expect(fitInRoom(STAGE, FREE)).toBe(FREE)
    expect(fitInRoom(STAGE, null)).toBeNull()
  })

  it('is the free part itself where no declared thing says that a fit keeps out of it', () => {
    says([{ ...PHASES_BAR, fit: 'over' }])
    expect(fitInRoom(STAGE, FREE)).toBe(FREE)
  })

  it('with the phases’ bar declared it starts under the bar at its tallest and a pin’s room, and ends over the band of a selection’s tools', () => {
    says([PHASES_BAR])
    const top = PHASES_BAR.gap + PHASES_BAR.sizes[0].height + PIN_ROOM
    expect(fitInRoom(STAGE, FREE)).toEqual({ x: 300, y: top, width: 1140, height: 674 - TOOLS_BAND - top })
  })

  it('where a declared thing says that a fit keeps out of it, everything is the shapes in sight; in every other view the rig’s own everything', () => {
    const doc = phasesFixture()
    says([PHASES_BAR])
    expect([...shapesFramedAlone(doc)!].sort()).toEqual(Object.keys(doc.nodes).sort())
    says([{ ...PHASES_BAR, fit: 'over' }])
    expect(shapesFramedAlone(doc)).toBeNull()
    says(null)
    expect(shapesFramedAlone(doc)).toBeNull()
  })

  it('works the sum from the whole stage where nothing else floats', () => {
    says([PHASES_BAR])
    const top = PHASES_BAR.gap + PHASES_BAR.sizes[0].height + PIN_ROOM
    expect(fitInRoom(STAGE, null)).toEqual({ x: 0, y: top, width: 1440, height: 720 - TOOLS_BAND - top })
  })

  it('says the band it keeps at the foot for a selection’s tools: from the fit’s foot to the free part’s', () => {
    says([PHASES_BAR])
    expect(bandAtFoot(STAGE, FREE)).toEqual({ x: 300, y: 674 - TOOLS_BAND, width: 1140, height: TOOLS_BAND })
    expect(bandAtFoot(STAGE, null)).toEqual({ x: 0, y: 720 - TOOLS_BAND, width: 1440, height: TOOLS_BAND })
  })

  it('says no band where nothing is worked, where no thing keeps its room and on a stage too low for one', () => {
    says(null)
    expect(bandAtFoot(STAGE, FREE)).toBeNull()
    expect(bandAtFoot(STAGE, null)).toBeNull()
    says([{ ...PHASES_BAR, room: 'none' }])
    expect(bandAtFoot(STAGE, FREE)).toBeNull()
    says([PHASES_BAR])
    expect(bandAtFoot({ width: 1440, height: 150 }, null)).toBeNull()
  })
})
