// @vitest-environment jsdom
import { Suspense, use } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeStage, openStage, show, state } from './ringStage.testkit'
import { wordsComingSince } from './wordsComing'
import { WordsToCome } from './WordsToCome'

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('@react-three/drei', async () => (await import('./ringLooks.testkit')).drei)

const NEVER = new Promise<never>(() => {})

/** Words whose font never comes. */
function Held(): never {
  return use(NEVER)
}

function showHeldWords(): void {
  show(
    <Suspense fallback={<WordsToCome />}>
      <Held />
    </Suspense>,
  )
}

/** The objects of the stage that stand where words are still to come. */
function places(): THREE.Object3D[] {
  const found: THREE.Object3D[] = []
  state().scene.traverse((object) => {
    if (wordsComingSince(object) !== null) found.push(object)
  })
  return found
}

describe('the place of words whose font is still on its way', () => {
  beforeEach(openStage)
  afterEach(closeStage)

  it('stands in the scene while the words are held back, and says since when', () => {
    const before = performance.now()
    showHeldWords()
    const [place, ...others] = places()
    expect(others).toEqual([])
    // By the clock: the moment is the thing that is read.
    expect(wordsComingSince(place)).toBeGreaterThanOrEqual(before)
    expect(wordsComingSince(place)).toBeLessThanOrEqual(performance.now())
  })

  it('keeps the moment it first stood there when the words around it are drawn again', () => {
    showHeldWords()
    const since = wordsComingSince(places()[0])
    showHeldWords()
    expect(places().map(wordsComingSince)).toEqual([since])
  })

  it('is nothing to anyone else: nothing to draw, nothing the pointer picks, nothing a box is measured by', () => {
    showHeldWords()
    const [place] = places()
    expect(['isMesh', 'isLine', 'isPoints', 'isSprite'].filter((kind) => kind in place)).toEqual([])
    expect(place.children).toEqual([])
    expect(new THREE.Raycaster(new THREE.Vector3(0, 10, 0), new THREE.Vector3(0, -1, 0)).intersectObject(state().scene, true)).toEqual([])
    expect(new THREE.Box3().setFromObject(state().scene).isEmpty()).toBe(true)
  })

  it('is no mark of any other object', () => {
    expect(wordsComingSince(new THREE.Object3D())).toBeNull()
  })
})
