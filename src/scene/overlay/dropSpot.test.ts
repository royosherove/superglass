// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../../model/defaults'
import type { Layer } from '../../model/types'
import { baseOf } from '../../solid/solid'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { DROP_SPOT, dropSpotAt, followHeldFiles, keepDropSpot, KEPT_AT_MOST_MS, showsAPlace, useDropSpot } from './dropSpot'
import { mountFakeStage } from './testing/fakeStage'
import { holdFrames } from './testing/frames'

/**
 * Where held files will stand, on the tests' stage: 800 by 600 seen from above, a pixel a unit, the world's
 * origin in its middle. So the point 37 right of the middle and 22 below it is (37, 22) of the layer.
 */
const POINTER = { x: 437, y: 322 }

const settings = (more: { snapToGrid?: boolean; gridSize?: number }) => {
  const { doc } = useDoc.getState()
  useDoc.setState({ doc: { ...doc, settings: { ...doc.settings, ...more } } })
}
const activeLayer = (more: Partial<Layer>) => {
  const { doc } = useDoc.getState()
  useDoc.setState({ doc: { ...doc, layers: doc.layers.map((layer) => (layer.id === useUI.getState().activeLayerId ? { ...layer, ...more } : layer)) } })
}

beforeEach(() => {
  const doc = createDocument('Test')
  useDoc.setState({ doc })
  useUI.setState({ activeLayerId: doc.layers[0].id, appMode: 'basic', presenting: false, exporting: false, diagramTransition: null })
  useDropSpot.setState({ at: null })
  settings({ snapToGrid: true, gridSize: 20 })
  mountFakeStage()
})

afterEach(() => {
  bridge.store = null
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('the point where held files will stand', () => {
  it('is the point of the active layer under the pointer, on the grid', () => {
    expect(dropSpotAt(POINTER.x, POINTER.y)).toEqual({ x: 40, z: 20 })
  })

  it('is the point to the unit where the drawing does not snap to a grid', () => {
    settings({ snapToGrid: false })
    const at = dropSpotAt(POINTER.x, POINTER.y)
    expect(at?.x).toBeCloseTo(37)
    expect(at?.z).toBeCloseTo(22)
  })

  it('is none while there is no stage', () => {
    bridge.store = null
    expect(dropSpotAt(POINTER.x, POINTER.y)).toBeNull()
  })

  it('is marked by a square as wide and deep as a body stands that nobody gave a size', () => {
    expect(baseOf({ width: 1, depth: 1, height: 1 })).toMatchObject(DROP_SPOT)
  })
})

describe('whether held files are shown a place', () => {
  it.each([
    ['a 3D model the browser names', ['model/stl']],
    ['a file of no kind, which a 3D model often is', ['']],
    ['a picture', ['image/png']],
    ['a file that becomes a card', ['application/pdf']],
    ['a JSON file beside a picture', ['application/json', 'image/png']],
  ])('%s is', (_, types) => {
    expect(showsAPlace(types)).toBe(true)
  })

  it('files that all say JSON are not: a diagram is opened and stands nowhere', () => {
    expect(showsAPlace(['application/json'])).toBe(false)
    expect(showsAPlace(['application/json', 'application/json'])).toBe(false)
  })

  it('a file of JSON lines is not in the AI factory interface, where it is a recorded run, and is in Basic, where it becomes a card', () => {
    expect(showsAPlace(['application/x-ndjson'])).toBe(true)
    useUI.setState({ appMode: 'factory' })
    expect(showsAPlace(['application/x-ndjson'])).toBe(false)
  })

  it.each<[string, () => void]>([
    ['while presenting', () => useUI.setState({ presenting: true })],
    ['while an export runs', () => useUI.setState({ exporting: true })],
    ['while one diagram is swapped for another', () => useUI.setState({ diagramTransition: 'entering' })],
    ['where the active layer is hidden', () => activeLayer({ visible: false })],
    ['where the active layer is locked', () => activeLayer({ locked: true })],
  ])('no file is %s', (_, make) => {
    make()
    expect(showsAPlace(['model/stl'])).toBe(false)
  })

  it('asking says nothing, also where the layer takes no shapes', () => {
    activeLayer({ locked: true })
    useUI.setState({ toasts: [] })
    showsAPlace(['model/stl'])
    expect(useUI.getState().toasts).toEqual([])
  })
})

describe('following the pointer that holds files', () => {
  /** How often the place was written since the call. */
  function writes(): () => number {
    let count = 0
    useDropSpot.subscribe(() => (count += 1))
    return () => count
  }

  it('ten moves before a frame comes show one place: the last', () => {
    const frames = holdFrames()
    const written = writes()
    const follower = followHeldFiles()
    for (let move = 0; move < 10; move++) follower.at(100 + move * 40, POINTER.y, ['model/stl'])
    expect(written()).toBe(0)
    expect(frames.waiting()).toBe(1)
    frames.come()
    expect(written()).toBe(1)
    expect(useDropSpot.getState().at).toEqual({ x: 60, z: 20 })
  })

  it('ten moves inside one cell of the grid, a frame after each, write the place once', () => {
    const frames = holdFrames()
    const written = writes()
    const follower = followHeldFiles()
    for (let move = 0; move < 10; move++) {
      follower.at(POINTER.x + (move % 3), POINTER.y + (move % 2), ['model/stl'])
      frames.come()
    }
    expect(written()).toBe(1)
    expect(useDropSpot.getState().at).toEqual({ x: 40, z: 20 })
  })

  it('shows no place for files that are shown none, and takes the place away when such files come', () => {
    const frames = holdFrames()
    const follower = followHeldFiles()
    follower.at(POINTER.x, POINTER.y, ['model/stl'])
    frames.come()
    follower.at(POINTER.x, POINTER.y, ['application/json'])
    frames.come()
    expect(useDropSpot.getState().at).toBeNull()
  })

  it('when the files are held no longer the place goes, and the frame that was asked for shows nothing', () => {
    const frames = holdFrames()
    const follower = followHeldFiles()
    follower.at(POINTER.x, POINTER.y, ['model/stl'])
    frames.come()
    follower.at(POINTER.x + 100, POINTER.y, ['model/stl'])
    follower.stop()
    expect(useDropSpot.getState().at).toBeNull()
    expect(frames.waiting()).toBe(0)
    frames.come()
    expect(useDropSpot.getState().at).toBeNull()
  })
})

describe('the place kept for files that were let go', () => {
  const shown = () => useDropSpot.getState().at

  it('is the drop point at once, and goes when what was let go stands', () => {
    const stands = keepDropSpot(POINTER.x, POINTER.y, ['model/stl'])
    expect(shown()).toEqual({ x: 40, z: 20 })
    stands()
    expect(shown()).toBeNull()
  })

  it('is none for files that are shown none: nothing is kept and nothing is taken away later', () => {
    const stands = keepDropSpot(POINTER.x, POINTER.y, ['application/json'])
    expect(shown()).toBeNull()
    const frames = holdFrames()
    const follower = followHeldFiles()
    follower.at(POINTER.x, POINTER.y, ['model/stl'])
    frames.come()
    stands()
    expect(shown()).toEqual({ x: 40, z: 20 })
  })

  it('goes by itself where nothing ever stands: a file whose bytes never come does not hold it for ever', () => {
    vi.useFakeTimers()
    keepDropSpot(POINTER.x, POINTER.y, ['model/stl'])
    vi.advanceTimersByTime(KEPT_AT_MOST_MS - 1)
    expect(shown()).toEqual({ x: 40, z: 20 })
    vi.advanceTimersByTime(1)
    expect(shown()).toBeNull()
  })

  it('is kept three times as long as a 3D model may be read for, so a reading that is stopped says why first', () => {
    expect(KEPT_AT_MOST_MS).toBe(30_000)
  })

  it('is taken over by files that are held next: what the earlier drop then says takes nothing away', () => {
    const frames = holdFrames()
    const stands = keepDropSpot(POINTER.x, POINTER.y, ['model/stl'])
    const follower = followHeldFiles()
    follower.at(POINTER.x + 100, POINTER.y, ['model/stl'])
    frames.come()
    expect(shown()).toEqual({ x: 140, z: 20 })
    stands()
    expect(shown()).toEqual({ x: 140, z: 20 })
  })

  it('is taken over by a later drop, whose own end takes it away', () => {
    const first = keepDropSpot(POINTER.x, POINTER.y, ['model/stl'])
    const second = keepDropSpot(POINTER.x + 100, POINTER.y, ['model/stl'])
    first()
    expect(shown()).toEqual({ x: 140, z: 20 })
    second()
    expect(shown()).toBeNull()
  })
})
