import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bridge } from '../scene/bridge'
import { namesOpeningHeld, namesOpeningOver, sayNamesArriving } from '../scene/names'
import { wordsComingMark } from '../scene/nodes/wordsComing'
import { bringStageToRest, hasArrived } from './arrived'
import type { StageAsked } from './arrived'
import { textBeingLaidOut } from './capture'

/** The scenes with a shape whose picture is on its way: a shape says it as it is laid on the stage (src/scene/nodes/imageTextures.ts). */
const pictured = vi.hoisted(() => new Set<object>())
vi.mock('../scene/nodes/imageTextures', async (original) => ({
  ...(await original<typeof import('../scene/nodes/imageTextures')>()),
  picturesOnTheirWay: (scene: object) => pictured.has(scene),
}))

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

  it('is false while a shape waits for its picture', () => {
    const stage = stageWith(new THREE.Mesh())
    pictured.add(stage.scene)
    expect(hasArrived(stage, false)).toBe(false)
    pictured.delete(stage.scene)
    expect(hasArrived(stage, false)).toBe(true)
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

describe('bringStageToRest', () => {
  const invalidate = vi.fn<() => void>()
  /** Puts a stage with these objects on the page: how many drawings it owes is set by each row. */
  const onThePage = (...objects: THREE.Object3D[]): StageAsked => {
    const stage = Object.assign(stageWith(...objects), { invalidate })
    vi.spyOn(bridge, 'root', 'get').mockReturnValue(stage as unknown as typeof bridge.root)
    return stage
  }
  /** What a look answers, and how the opening of the names stands after it: held, over, and how many drawings were asked for. */
  const look = (): unknown[] => [bringStageToRest(), namesOpeningHeld(), !namesOpeningHeld() && namesOpeningOver(false), invalidate.mock.calls.length]

  beforeEach(() => {
    invalidate.mockClear()
    sayNamesArriving(true)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    sayNamesArriving(false)
  })

  it('holds the opening of the names while anything else is on its way, ends it once two looks in a row find nothing else, and asks for the drawing it ends with', () => {
    const stage = onThePage()
    stage.internal.frames = 1
    expect(look()).toEqual([false, true, false, 0])
    stage.internal.frames = 0
    expect(look()).toEqual([false, true, false, 0])
    expect(look()).toEqual([false, false, true, 1])
    // That drawing says that the names have arrived.
    sayNamesArriving(false)
    expect(look()).toEqual([true, false, true, 1])
  })

  it('counts its two looks anew after one that finds a text in the making, and holds an opening again that it had ended', () => {
    const text = textInTheMaking({ _isSyncing: true })
    onThePage(text)
    const making = (is: boolean): void => void Object.assign(text, { _isSyncing: is })
    expect(look()).toEqual([false, true, false, 0])
    making(false)
    expect(look()).toEqual([false, true, false, 0])
    making(true)
    expect(look()).toEqual([false, true, false, 0])
    making(false)
    expect(look()).toEqual([false, true, false, 0])
    expect(look()).toEqual([false, false, true, 1])
    making(true)
    expect(look()).toEqual([false, true, false, 1])
  })

  it('answers at once where nothing is on its way, and asks for no drawing', () => {
    sayNamesArriving(false)
    onThePage()
    expect(look().filter((_, at) => at === 0 || at === 3)).toEqual([true, 0])
  })
})
