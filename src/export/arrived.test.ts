import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { wordsComingMark } from '../scene/nodes/wordsComing'
import { hasArrived } from './arrived'
import type { StageAsked } from './arrived'
import { textBeingLaidOut } from './capture'

/** A stage that owes no drawing, with these objects in its scene. */
function stageWith(...objects: THREE.Object3D[]): StageAsked {
  const scene = new THREE.Scene()
  scene.add(...objects)
  return { scene, internal: { frames: 0 } }
}

/** An object as the scene's text renderer says of a text that is being laid out. */
function textInTheMaking(state: { _needsSync?: boolean; _isSyncing?: boolean }): THREE.Object3D {
  return Object.assign(new THREE.Mesh(), state)
}

/** The place-holder of words whose font is on its way, put on the stage so many milliseconds ago. */
function wordsToCome(ago: number): THREE.Object3D {
  const holder = new THREE.Object3D()
  holder.userData = wordsComingMark(performance.now() - ago)
  return holder
}

describe('hasArrived', () => {
  it('is true the moment nothing is arriving: a stage with no shape, and one whose names are off, wait for nothing', () => {
    expect(hasArrived(stageWith(), false)).toBe(true)
    expect(hasArrived(stageWith(new THREE.Mesh(), textInTheMaking({ _needsSync: false, _isSyncing: false })), false)).toBe(true)
  })

  it('is false before the page has a stage, and while a drawing is owed', () => {
    expect(hasArrived(null, false)).toBe(false)
    expect(hasArrived({ ...stageWith(), internal: { frames: 1 } }, false)).toBe(false)
  })

  it('is false while a text that would be drawn is being laid out', () => {
    expect(hasArrived(stageWith(textInTheMaking({ _needsSync: true })), false)).toBe(false)
    expect(hasArrived(stageWith(textInTheMaking({ _isSyncing: true })), false)).toBe(false)
  })

  it('is false while words wait for their font, also after a capture has lost its patience with them', () => {
    const waiting = stageWith(wordsToCome(5_000))
    expect(textBeingLaidOut(waiting.scene)).toBe(false)
    expect(hasArrived(waiting, false)).toBe(false)
  })

  it('is false while readable names are still on their way', () => {
    expect(hasArrived(stageWith(), true)).toBe(false)
  })

  it('does not wait for what is out of sight: a text or a place-holder on a hidden layer is not drawn', () => {
    const hidden = new THREE.Group()
    hidden.visible = false
    hidden.add(textInTheMaking({ _needsSync: true }), wordsToCome(0))
    expect(hasArrived(stageWith(hidden), false)).toBe(true)
  })
})
