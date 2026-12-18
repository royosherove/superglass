// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createRoot, extend, useFrame } from '@react-three/fiber'
import type { ReconcilerRoot, RenderCallback, RootStore } from '@react-three/fiber'
import { act } from 'react'
import type { ReactNode, RefObject } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { EdgesView } from './EdgesView'
import { HooksKeepTheirPlace, subscribeInPlace } from './frameHooks'
import { NodesView } from './NodesView'

/**
 * A frame hook of the scene stands in the 3D library's one list where the library's own sort would leave it,
 * and no list is sorted to put it there. Held against the installed library itself: its own `subscribe` on one
 * stage, ours on another, the same hooks handed to both.
 */

/** The version of the library that is installed, from its own package file. */
const INSTALLED = (JSON.parse(readFileSync(path.resolve(__dirname, '../../node_modules/@react-three/fiber/package.json'), 'utf8')) as { version: string }).version
/** The version whose `subscribe` and whose walk of a frame src/scene/frameHooks.ts was read against. */
const READ_AGAINST = '9.8.2'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

type Hook = RefObject<RenderCallback>

/** The priorities the scene's hooks are handed in, and one above nought (a hook that takes the rendering). */
const PRIORITIES = [-3, -2, -1, -0.5, -0.25, 0, 0, 0, 1]

const roots: ReconcilerRoot<HTMLCanvasElement>[] = []

/** A stage with no graphics card behind it, whose frames come only when a row asks for one. */
function stage(): { root: ReconcilerRoot<HTMLCanvasElement>; store: RootStore } {
  const canvas = document.createElement('canvas')
  const renderer = {
    render: () => {},
    setSize: () => {},
    setPixelRatio: () => {},
    getPixelRatio: () => 1,
    dispose: () => {},
    domElement: canvas,
    shadowMap: { enabled: false, type: 1, needsUpdate: false },
    xr: { enabled: false, isPresenting: false, addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  } as unknown as WebGLRenderer
  const root = createRoot(canvas)
  roots.push(root)
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true })
  let store: RootStore | undefined
  act(() => {
    store = root.render(null)
  })
  if (!store) throw new Error('the stage did not open')
  return { root, store }
}

/** The library's own list of hooks, as the names given to them. */
function listed(store: RootStore, names: Map<Hook, string>): string[] {
  return store.getState().internal.subscribers.map((hook) => `${names.get(hook.ref)} at ${hook.priority}`)
}

/** Whole numbers below `below`, the same ones at every run. */
function numbers(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state % below
  }
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterEach(() => {
  vi.restoreAllMocks()
  for (const root of roots.splice(0)) act(() => root.unmount())
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('a hook is put where the library would sort it to', () => {
  it('the list is the library’s own, hook for hook, after every hook that comes and every one that goes', () => {
    const theirs = stage().store
    const ours = stage().store
    const library = theirs.getState().internal.subscribe
    const inPlace = subscribeInPlace(ours, ours.getState().internal.subscribe)
    const names = new Map<Hook, string>()
    const standing: { off: [() => void, () => void] }[] = []
    const next = numbers(7)
    for (let step = 0; step < 3000; step++) {
      const before = [theirs.getState().internal.subscribers, ours.getState().internal.subscribers]
      const goes = standing.length > 0 && next(3) === 0
      if (goes) {
        const [gone] = standing.splice(next(standing.length), 1)
        gone.off[0]()
        gone.off[1]()
      } else {
        const hook: Hook = { current: () => {} }
        names.set(hook, `hook ${step}`)
        const priority = PRIORITIES[next(PRIORITIES.length)]
        standing.push({ off: [library(hook, priority, theirs), inPlace(hook, priority, ours)] })
      }
      expect(listed(ours, names)).toEqual(listed(theirs, names))
      expect(ours.getState().internal.priority).toBe(theirs.getState().internal.priority)
      // A hook that comes changes the list that a frame may be walking; one that goes leaves that list as it was.
      expect(ours.getState().internal.subscribers === before[1]).toBe(theirs.getState().internal.subscribers === before[0])
      expect(theirs.getState().internal.subscribers === before[0]).toBe(!goes)
    }
    expect(standing.length).toBeGreaterThan(500)
  })

  it.each([
    ['one more at the same priority', 0],
    ['one more that runs before every hook of the walk', -1],
  ])('a hook that comes in the middle of a frame runs as it does in the library: %s', (_name, priority) => {
    const said = [stage().store, stage().store].map((store, which) => {
      const subscribe = which === 0 ? store.getState().internal.subscribe : subscribeInPlace(store, store.getState().internal.subscribe)
      const ran: string[] = []
      const hook = (name: string, then?: () => void): Hook => ({
        current: () => {
          ran.push(name)
          then?.()
        },
      })
      let added = false
      subscribe(hook('first'), 0, store)
      subscribe(
        hook('second', () => {
          if (added) return
          added = true
          subscribe(hook('late'), priority, store)
        }),
        0,
        store,
      )
      subscribe(hook('third'), 0, store)
      act(() => store.getState().advance(1))
      act(() => store.getState().advance(2))
      return ran
    })
    expect(said[1]).toEqual(said[0])
    expect(said[0]).toContain('late')
  })

  it('a hook that goes in the middle of a frame still runs in that frame, as it does in the library', () => {
    const said = [stage().store, stage().store].map((store, which) => {
      const subscribe = which === 0 ? store.getState().internal.subscribe : subscribeInPlace(store, store.getState().internal.subscribe)
      const ran: string[] = []
      const off: (() => void)[] = []
      const hook = (name: string, then?: () => void): Hook => ({
        current: () => {
          ran.push(name)
          then?.()
        },
      })
      subscribe(
        hook('first', () => off.pop()?.()),
        0,
        store,
      )
      off.push(subscribe(hook('second'), 0, store))
      act(() => store.getState().advance(1))
      act(() => store.getState().advance(2))
      return ran
    })
    expect(said[1]).toEqual(said[0])
    expect(said[0]).toEqual(['first', 'second', 'first'])
  })

  it('a hook that is taken out twice leaves the list and the count of hooks that draw as the library does', () => {
    const said = [stage().store, stage().store].map((store, which) => {
      const subscribe = which === 0 ? store.getState().internal.subscribe : subscribeInPlace(store, store.getState().internal.subscribe)
      const names = new Map<Hook, string>()
      const hook = (name: string): Hook => {
        const made: Hook = { current: () => {} }
        names.set(made, name)
        return made
      }
      subscribe(hook('stays'), 1, store)
      const off = subscribe(hook('goes'), 1, store)
      off()
      off()
      return { list: listed(store, names), draws: store.getState().internal.priority }
    })
    expect(said[1]).toEqual(said[0])
    expect(said[0].list).toEqual(['stays at 1'])
  })
})

describe('the library is the one the place of a hook was held against', () => {
  it(`@react-three/fiber ${READ_AGAINST}: before this number is moved, read src/scene/frameHooks.ts against the new version's subscribe and its walk of a frame`, () => {
    expect(INSTALLED).toBe(READ_AGAINST)
  })
})

describe('a stage whose store is not what the file expects is left to the library', () => {
  /** The stage's private part, as loosely as a new version of the library may hold it. */
  const internalOf = (store: RootStore) => store.getState().internal as unknown as Record<string, unknown>
  const child = (
    <HooksKeepTheirPlace>
      <group name="child" />
    </HooksKeepTheirPlace>
  )

  it('a stage as the library makes it is handed the function of this file, once', () => {
    const { root, store } = stage()
    const own = internalOf(store).subscribe
    act(() => root.render(child))
    const first = internalOf(store).subscribe
    expect(first).not.toBe(own)
    act(() => root.render(child))
    expect(internalOf(store).subscribe).toBe(first)
    expect(store.getState().scene.children.map((object) => object.name)).toEqual(['child'])
  })

  it('no `subscribe` in the store: nothing is laid, nothing is thrown and the scene is drawn', () => {
    const { root, store } = stage()
    delete internalOf(store).subscribe
    expect(() => act(() => root.render(child))).not.toThrow()
    expect('subscribe' in internalOf(store)).toBe(false)
    expect(store.getState().scene.children.map((object) => object.name)).toEqual(['child'])
  })

  it('a list of hooks that is no array: the library’s own function stays', () => {
    const { root, store } = stage()
    const own = internalOf(store).subscribe
    internalOf(store).subscribers = new Set()
    expect(() => act(() => root.render(child))).not.toThrow()
    expect(internalOf(store).subscribe).toBe(own)
    expect(store.getState().scene.children.map((object) => object.name)).toEqual(['child'])
  })

  it('a list that stops being an array after the function was laid: the hook is handed to the library’s own', () => {
    const { store } = stage()
    const own = vi.fn(() => () => {})
    const inPlace = subscribeInPlace(store, own)
    internalOf(store).subscribers = undefined
    const hook: Hook = { current: () => {} }
    expect(() => inPlace(hook, 0, store)).not.toThrow()
    expect(own).toHaveBeenCalledExactlyOnceWith(hook, 0, store)
  })
})

describe('a large drawing mounts', () => {
  const SHAPES = 600

  /** 600 shapes in rows of 30 on one layer, each with a connector to the next. */
  function large() {
    const doc = createDocument('large')
    const layerId = doc.layers[0].id
    for (let i = 0; i < SHAPES; i++) doc.nodes[`n${i}`] = createNode({ id: `n${i}`, x: (i % 30) * 400, z: Math.floor(i / 30) * 300, layerId })
    for (let i = 0; i < SHAPES; i++) doc.edges[`e${i}`] = createEdge({ id: `e${i}`, source: `n${i}`, target: `n${(i + 1) % SHAPES}` })
    return doc
  }

  it('without one sort of the list of hooks, and every hook still stands in the list by itself', () => {
    useUI.setState({ appMode: 'basic', viewMode: '2d', selection: { nodeIds: [], edgeIds: [] }, focusLayerIds: [], exporting: false, editing: null })
    useDoc.getState().setDocument(large())
    const { root, store } = stage()
    const sort = Array.prototype.sort
    let sorts = 0
    vi.spyOn(Array.prototype, 'sort').mockImplementation(function (this: unknown[], ...how: Parameters<typeof sort>) {
      if (this === store.getState().internal.subscribers) sorts++
      return sort.apply(this, how)
    })
    act(() => {
      root.render(
        <HooksKeepTheirPlace>
          <EdgesView />
          <NodesView />
        </HooksKeepTheirPlace>,
      )
    })
    const hooks = store.getState().internal.subscribers
    // Five a connector and one a shape at the least: none was folded into another.
    expect(hooks.length).toBeGreaterThanOrEqual(SHAPES * 4 + SHAPES)
    expect(hooks.every((hook, at) => at === 0 || hooks[at - 1].priority <= hook.priority)).toBe(true)
    expect(sorts).toBe(0)
  })
})


describe('a large drawing leaves the stage', () => {
  const SHAPES = 2000
  const CONNECTORS = 3000
  const idle = () => {}
  const stays = () => {}

  /** One frame hook under a shape or a connector, laid by the library's own `useFrame`. */
  function Part(): null {
    useFrame(idle)
    return null
  }

  /** The two hooks of a shape: its own and the one of its name. */
  function Shape(): ReactNode {
    useFrame(idle)
    return <Part />
  }

  /** The five hooks of a connector: three of its own, one of them before every other, and one for its line and one for its head. */
  function Connector(): ReactNode {
    useFrame(idle, -1)
    useFrame(idle)
    useFrame(idle)
    return (
      <>
        <Part />
        <Part />
      </>
    )
  }

  /** Hooks of the stage itself, which stay when a drawing leaves: one among the earliest, one at nought and one that draws. */
  function OfTheStage(): null {
    useFrame(stays, -1)
    useFrame(stays)
    useFrame(stays, 1)
    return null
  }

  function Stage({ drawing }: { drawing: boolean }): ReactNode {
    return (
      <HooksKeepTheirPlace>
        <OfTheStage />
        {drawing && Array.from({ length: CONNECTORS }, (_, at) => <Connector key={`connector ${at}`} />)}
        {drawing && Array.from({ length: SHAPES }, (_, at) => <Shape key={`shape ${at}`} />)}
        <OfTheStage />
      </HooksKeepTheirPlace>
    )
  }

  it('no hook of the list is asked whether it is the one that goes, and the hooks that stay keep their order', () => {
    const { root, store } = stage()
    act(() => root.render(<Stage drawing />))
    const all = store.getState().internal.subscribers
    expect(all).toHaveLength(SHAPES * 2 + CONNECTORS * 5 + 6)
    const staying = all.filter((hook) => hook.ref.current === stays)
    let asked = 0
    for (const hook of all) {
      const { ref } = hook
      Object.defineProperty(hook, 'ref', {
        get: () => {
          asked++
          return ref
        },
      })
    }
    act(() => root.render(<Stage drawing={false} />))
    expect(asked).toBe(0)
    const left = store.getState().internal.subscribers
    expect(left.map((hook) => staying.indexOf(hook))).toEqual([0, 1, 2, 3, 4, 5])
    expect(left.map((hook) => hook.priority)).toEqual([-1, -1, 0, 0, 1, 1])
    expect(store.getState().internal.priority).toBe(2)
  })
})
