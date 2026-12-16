// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { useDoc } from '../../store/docStore'
import { ARRIVE_MS } from '../liveChanges'
import { DURATION } from './constants'
import { easeOut } from './math'
import { mount, stageForEachCase, TO_REST } from './testing/keptViewStage'
import type { Kit } from './testing/keptViewStage'

stageForEachCase()

/** A view that a person placed: closed in on the middle of the drawing, at rest. */
function closedIn(): Kit {
  const made = mount('2d')
  made.cam.zoomBy(3, { animate: false })
  made.frames(TO_REST)
  return made
}

/** Every move the rig sends the camera on from here: how long each lasts and by which ease. */
function moves(made: Kit) {
  const go = vi.spyOn(made.inside.motion as unknown as { go: (to: unknown, lasts: number, ease?: unknown) => Promise<void> }, 'go')
  return () => go.mock.calls.map(([, lasts, ease]) => [lasts, ease])
}

describe('the least move for shapes that are being drawn in, on the stage', () => {
  it('is fast at first and takes as long as a shape takes to arrive; any other least move takes the time and the ease of a fit', () => {
    const made = closedIn()
    const sent = moves(made)
    made.cam.fit(['b'], { least: true, arriving: true })
    made.frames(TO_REST)
    made.cam.fit(['a'], { least: true })
    expect(sent()).toEqual([[ARRIVE_MS / 1000, easeOut], [DURATION.fit, undefined]])
  })

  it('moves nothing where the view holds the shape that comes, and never comes closer', () => {
    const made = closedIn()
    const before = made.cam.getPose().zoom
    made.cam.fit(['b'], { least: true, arriving: true })
    made.frames(TO_REST)
    expect(made.cam.getPose().zoom).toBeLessThanOrEqual(before)
    const sent = moves(made)
    made.cam.fit(['b'], { least: true, arriving: true })
    expect(sent()).toEqual([])
  })

  it('keeps what stood in sight beside what comes: after the move a least move for the shape that stood there has nothing to do', () => {
    const made = closedIn()
    made.cam.fit(['c'], { least: true })
    made.frames(TO_REST)
    made.cam.fit(['d'], { least: true, arriving: true })
    made.frames(TO_REST)
    const sent = moves(made)
    made.cam.fit(['c'], { least: true })
    made.cam.fit(['d'], { least: true })
    expect(sent()).toEqual([])
  })

  it('moves nothing for a shape that is not on the stage: one on a layer that is hidden, one that the drawing has not', () => {
    const made = closedIn()
    const doc = useDoc.getState().doc
    useDoc.setState({ doc: { ...doc, layers: doc.layers.map((layer) => (layer.id === 'top' ? { ...layer, visible: false } : layer)) } })
    made.frames(TO_REST)
    const sent = moves(made)
    made.cam.fit(['c', 'nowhere'], { least: true, arriving: true })
    expect(sent()).toEqual([])
    expect(useDoc.getState().doc.layers.find((layer) => layer.id === 'top')?.visible).toBe(false)
  })

  it('says whether the framing is the automatic one: as the stage is framed it is, and no more once a person zoomed', () => {
    const made = mount('2d')
    expect(made.cam.framingIsAutomatic?.()).toBe(true)
    made.cam.zoomBy(3, { animate: false })
    made.frames(TO_REST)
    expect(made.cam.framingIsAutomatic?.()).toBe(false)
  })
})
