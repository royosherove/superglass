import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bridge } from '../bridge'
import { handPoints, viewMovedSinceHand } from './viewAtHand'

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
