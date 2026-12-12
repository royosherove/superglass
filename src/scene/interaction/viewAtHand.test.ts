import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bridge } from '../bridge'
import { handPoints, personZooms, viewDrawn, viewMovedSinceHand, viewOnlyZoomedSinceHand } from './viewAtHand'

vi.mock('../bridge', () => ({ bridge: { root: null } }))

const scene = bridge as { root: { camera: THREE.Camera } | null }

describe('where the view stood when the hand last pointed', () => {
  let camera: THREE.PerspectiveCamera

  beforeEach(() => {
    camera = new THREE.PerspectiveCamera(40, 16 / 9, 1, 10000)
    scene.root = { camera }
  })

  afterEach(() => {
    scene.root = null
  })

  it('has not moved while the camera stands where the hand pointed', () => {
    handPoints()
    expect(viewMovedSinceHand()).toBe(false)
  })

  it('has moved once the camera slides, turns or zooms, before any frame is drawn, until the hand points again', () => {
    const moves: Array<() => void> = [
      () => camera.position.set(10, 0, 0),
      () => camera.rotation.set(0, 0.2, 0),
      () => {
        camera.zoom = 2
        camera.updateProjectionMatrix()
      },
    ]
    for (const move of moves) {
      handPoints()
      move()
      expect(viewMovedSinceHand()).toBe(true)
      handPoints()
      expect(viewMovedSinceHand()).toBe(false)
    }
  })

  it('says nothing moved where there is no scene', () => {
    scene.root = null
    expect(viewMovedSinceHand()).toBe(false)
  })
})

/** The rows of a view that only a zoom of the person has moved: the rig says after each frame whether it was one. */
describe('whether the view has moved since the hand pointed only in frames in which the person zoomed', () => {
  let camera: THREE.PerspectiveCamera
  /** A frame of the rig that moved the camera nearer. */
  const nearer = (zoomed: boolean): void => {
    camera.position.z -= 5
    viewDrawn(zoomed)
  }
  /** A frame of the rig that slid the camera aside. */
  const aside = (zoomed: boolean): void => {
    camera.position.x += 5
    viewDrawn(zoomed)
  }

  beforeEach(() => {
    camera = new THREE.PerspectiveCamera(40, 16 / 9, 1, 10000)
    camera.position.set(0, 0, 100)
    scene.root = { camera }
    handPoints()
    viewDrawn(false)
  })

  afterEach(() => {
    scene.root = null
  })

  it('is not so while the view stands where the hand pointed, whatever the rig says of its frames', () => {
    viewDrawn(true)
    expect(viewOnlyZoomedSinceHand()).toBe(false)
    expect(viewMovedSinceHand()).toBe(false)
  })

  it('is so through every frame of a zoom, and after the zoom has ended', () => {
    nearer(true)
    expect(viewOnlyZoomedSinceHand()).toBe(true)
    nearer(true)
    viewDrawn(false)
    expect(viewOnlyZoomedSinceHand()).toBe(true)
    expect(viewMovedSinceHand()).toBe(true)
  })

  it('is so where the view slid in a frame in which the person zoomed: two fingers that slide while their pinch glides', () => {
    aside(true)
    expect(viewOnlyZoomedSinceHand()).toBe(true)
  })

  it('is not so once a frame has moved the view without a zoom, before or after a zoom, and stays so through a later zoom', () => {
    nearer(true)
    aside(false)
    expect(viewOnlyZoomedSinceHand()).toBe(false)
    nearer(true)
    expect(viewOnlyZoomedSinceHand()).toBe(false)
    expect(viewMovedSinceHand()).toBe(true)
  })

  it('is not so for a move that no frame of the rig has drawn yet', () => {
    nearer(true)
    camera.position.x += 5
    expect(viewOnlyZoomedSinceHand()).toBe(false)
  })

  it('begins anew when the hand points', () => {
    aside(false)
    handPoints()
    expect(viewOnlyZoomedSinceHand()).toBe(false)
    nearer(true)
    expect(viewOnlyZoomedSinceHand()).toBe(true)
  })

  it('says that the person zooms for as long as the rig said so of its last frame', () => {
    expect(personZooms()).toBe(false)
    viewDrawn(true)
    expect(personZooms()).toBe(true)
    viewDrawn(false)
    expect(personZooms()).toBe(false)
  })

  it('says no zoom where there is no scene', () => {
    scene.root = null
    expect(viewOnlyZoomedSinceHand()).toBe(false)
  })
})
