// @vitest-environment jsdom
import type { RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import type { ArchDocument, ID } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { hold, moved } from '../../scene/stage/testing/laterPlace'
import { useDoc } from '../../store/docStore'
import type { Box } from '../kit/placement'
import type { Seen } from './place'
import { card, pointAt, rest, theCardOnAPage, wait } from './testing/cardOnPage'

vi.mock('../layerSign/box', () => ({ layerSignBox: (): Box | null => null }))
// The maker of the small picture is src/ui/diagramPicture's own to test: here a row draws its empty plate.
vi.mock('../diagramPicture/usePicture', () => ({ loadPictureMaker: async () => () => null, usePicture: () => null }))
vi.mock('../../scene/bridge', async (original) => ({
  ...(await original<typeof import('../../scene/bridge')>()),
  worldToScreen: (p: { x: number; y: number; z: number }) => ({ x: 400 + p.x, y: 300 + p.z - p.y, behind: false }),
}))

/** What the card was last handed to choose its place among. */
const placed = vi.hoisted(() => ({ among: null as Seen | null }))
vi.mock('./place', async (original) => {
  const place = await original<typeof import('./place')>()
  const steadyPlace: typeof place.steadyPlace = (...how) => {
    const choose = place.steadyPlace(...how)
    return (pointer, size, seen, ...more) => {
      placed.among = seen
      return choose(pointer, size, seen, ...more)
    }
  }
  return { ...place, steadyPlace }
})

/*
 * What the card of a hover keeps off at its shape while a phase is shown: the box of the shape, the room of the
 * name under it and its four connection dots, as the card hands them to the choice of its place. The stage is a
 * box of 800 by 600 at 10, 20 of the window, seen straight from above.
 */

theCardOnAPage()

const { today: FIRST, pilot: LATER } = FIXTURE_PHASES
/** A shape of every phase of the drawing of three phases, a free place south-west of its row, and a larger size. */
const WANDERS = 'n_review'
const SOUTH_WEST = { x: -215, z: 330 }
const DEEPER = { width: 150, depth: 210 }

const carried = (from: ID | null): ArchDocument => moved(WANDERS, SOUTH_WEST, from)
function grown(from: ID | null): ArchDocument {
  const drawing = phasesFixture()
  if (from === null) Object.assign(drawing.nodes[WANDERS].size, DEEPER)
  else drawing.nodes[WANDERS].later = [{ from, size: { ...DEEPER } }]
  return drawing
}

beforeEach(() => {
  const camera = new THREE.OrthographicCamera(-400, 400, 300, -300, 0.1, 5000)
  camera.position.set(0, 1000, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  camera.updateProjectionMatrix()
  const canvas = document.createElement('canvas')
  canvas.getBoundingClientRect = () => new DOMRect(10, 20, 800, 600)
  // No event of a pointer has come to the scene: it does not look again where the pointer rests.
  const root = { camera, size: { width: 800, height: 600 }, gl: { domElement: canvas }, internal: { lastEvent: { current: null } }, events: {}, invalidate: () => {} }
  bridge.store = { getState: () => root } as unknown as RootStore
})

afterEach(() => {
  act(() => hold(null))
  bridge.store = null
  placed.among = null
})

/** What the card of a hover of the wanderer keeps off at its own shape, in `drawing` with `phase` shown; no phase for null. */
function keptOff(drawing: ArchDocument, phase: ID | null): Pick<Seen, 'shape' | 'nameUnder' | 'dots'> {
  pointAt(null)
  wait(1000)
  expect(card()).toBeNull()
  placed.among = null
  act(() => {
    useDoc.getState().setDocument(drawing)
    hold(phase)
  })
  pointAt(WANDERS)
  rest()
  expect(card()).not.toBeNull()
  const { shape, nameUnder, dots } = placed.among!
  return { shape, nameUnder, dots }
}

describe('what the card of a hover keeps off at its shape, with a phase shown', () => {
  it.each([
    ['stands in another place', carried],
    ['has another size', grown],
  ])('is the shape, the name under it and the four dots of a drawing whose file has the shape so, where the shape %s from the phase shown on', (_, differing) => {
    const drawn = keptOff(differing(LATER), LATER)
    expect(drawn.nameUnder).not.toBeNull()
    expect(drawn.dots).toHaveLength(4)
    expect(drawn).toEqual(keptOff(differing(null), LATER))
    const plain = keptOff(phasesFixture(), LATER)
    expect(drawn.nameUnder).not.toEqual(plain.nameUnder)
    expect(drawn.dots).not.toEqual(plain.dots)
  })

  it.each([
    ['no phase', null],
    ['the first phase', FIRST],
  ])('with %s shown is, to the number, what it is of the drawing without the entry', (_, phase) => {
    const plain = keptOff(phasesFixture(), phase)
    expect(plain.nameUnder).not.toBeNull()
    expect(keptOff(carried(LATER), phase)).toEqual(plain)
    expect(keptOff(grown(LATER), phase)).toEqual(plain)
  })
})
