import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { startViewOf } from '../model/startView'
import type { CameraPose } from '../model/types'
import { isLowView, LOW_VIEW_LEAVE, viewOf } from '../scene/nodes/labelView'
import { ISO_POLAR } from '../scene/stage/constants'
import { loadSample, SAMPLES } from './index'

/**
 * The names of shapes on the examples. In the 3D view a name that lies flat stands up facing the camera in the low
 * view (scene/nodes/labelView.ts). Every example opens looking down on its drawing, so it opens with its names
 * lying; the kept views that look from low down are named here.
 */

/** By how many degrees a kept view looks down on its drawing, as the names on the stage reckon it. */
function looksDownBy(pose: CameraPose): number {
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(...pose.position)
  camera.lookAt(...pose.target)
  return viewOf(camera)!.elevation
}

/** The kept views of every example with how far each looks down, as `example: view`. */
function keptViews(): { view: string; down: number }[] {
  return SAMPLES.flatMap(({ id }) => loadSample(id)!.views.map((view) => ({ view: `${id}: ${view.name}`, down: looksDownBy(view.pose) })))
}

describe('the names of shapes on the examples', () => {
  it('lie where every example opens: none opens with a kept view or with labels that face the camera, and a drawing opens looking down by more than names need to lie', () => {
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)!
      expect(startViewOf(doc.views), id).toBeUndefined()
      expect(doc.settings.labelMode, id).not.toBe('billboard')
    }
    expect(90 - THREE.MathUtils.radToDeg(ISO_POLAR)).toBeGreaterThan(LOW_VIEW_LEAVE)
  })

  it('stand in the kept views that look at a drawing from low down, and in those alone', () => {
    const low = keptViews()
      .filter(({ down }) => isLowView(down, false))
      .map(({ view, down }) => `${view} (${down.toFixed(1)})`)
    expect(low).toEqual(['whiteboard-workflow: From the start (17.0)', 'threats-by-trust: From the side (14.0)'])
  })

  it('stay as they were in a kept view between the two marks: lying when it is reached from above, standing from below', () => {
    const between = keptViews()
      .filter(({ down }) => !isLowView(down, false) && isLowView(down, true))
      .map(({ view, down }) => `${view} (${down.toFixed(1)})`)
    expect(between).toEqual([
      'ticket-to-pull-request: Along the line (22.0)',
      'emails-filtered: Along the intake (22.0)',
      'ai-software-factory: The way to production (20.0)',
      'abstract-one-station: Overview (20.0)',
      'whiteboard-workflow: Who writes the code (24.0)',
      'event-pipeline: Down the stream (24.0)',
      'when-an-event-fails: What fails (26.0)',
      'attack-tree: Standing (22.0)',
    ])
  })
})
