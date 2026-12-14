// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { CUT_MS } from '../layerDive'
import { beginLayerMotion, layerMotionFrame, resetLayerMotion, TRAVEL_MS } from '../layerMotion/motion'
import { useLayersAway } from './layersAway'

/**
 * Which layers "Show this layer and those beneath" has taken off the stage and which are hidden here, as the
 * connectors count them: the real hook in a component, on a clock that stands in.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

let root: Root
/** What the hook answered each time the component was drawn. */
let answers: string[][] = []

function Probe({ doc }: { doc: ArchDocument }) {
  answers.push([...useLayersAway(doc)])
  return null
}

/** Four layers, bottom to top: the first, then `b`, `c` and `d`. */
function stack(): ArchDocument {
  const doc = createDocument('away')
  doc.layers.push(createLayer('B', 1, 'b'), createLayer('C', 2, 'c'), createLayer('D', 3, 'd'))
  return doc
}

const away = () => answers[answers.length - 1]

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  answers = []
  root = createRoot(document.createElement('div'))
})

afterEach(() => {
  act(() => root.unmount())
  resetLayerMotion()
  act(() => useUI.setState({ layerCutId: null, layerCutHeldId: null, asideLayerIds: [] }))
  vi.useRealTimers()
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the layers a way of looking has taken away', () => {
  it('are none with every layer on the stage', () => {
    act(() => root.render(<Probe doc={stack()} />))
    expect(away()).toEqual([])
  })

  it('are the layers above the one that look is pinned at', () => {
    act(() => root.render(<Probe doc={stack()} />))
    act(() => useUI.setState({ layerCutId: 'b' }))
    expect(away()).toEqual(['c', 'd'])
  })

  it('are the layers above the one that is held, which wins over the pinned one while it lasts', () => {
    act(() => useUI.setState({ layerCutId: 'b', layerCutHeldId: 'c' }))
    act(() => root.render(<Probe doc={stack()} />))
    expect(away()).toEqual(['d'])
  })

  it('stay away for as long as a layer takes to come back, in every answer from the one that sees the look end', () => {
    act(() => root.render(<Probe doc={stack()} />))
    act(() => useUI.setState({ layerCutId: 'b' }))
    answers = []
    act(() => useUI.setState({ layerCutId: null }))
    // Not one answer without them: a connector that turned whole at once would go out with the layer that returns.
    expect(answers.length).toBeGreaterThan(0)
    for (const answer of answers) expect(answer).toEqual(['c', 'd'])
    act(() => vi.advanceTimersByTime(CUT_MS - 1))
    expect(away()).toEqual(['c', 'd'])
    act(() => vi.advanceTimersByTime(1))
    expect(away()).toEqual([])
  })

  it('keep only the layers the look let go when it moves up', () => {
    act(() => root.render(<Probe doc={stack()} />))
    act(() => useUI.setState({ layerCutId: 'b' }))
    act(() => useUI.setState({ layerCutId: 'c' }))
    expect([...away()].sort()).toEqual(['c', 'd'])
    act(() => vi.advanceTimersByTime(CUT_MS))
    expect(away()).toEqual(['d'])
  })

  it('answer with the same set while it names the same layers, whatever else of the document changes', () => {
    const doc = stack()
    const seen: Array<ReadonlySet<string>> = []
    function Kept({ of }: { of: ArchDocument }) {
      seen.push(useLayersAway(of))
      return null
    }
    act(() => root.render(<Kept of={doc} />))
    act(() => useUI.setState({ layerCutId: 'b' }))
    const before = seen[seen.length - 1]
    act(() => root.render(<Kept of={{ ...doc, name: 'another name', layers: doc.layers.map((layer) => ({ ...layer })) }} />))
    expect(seen[seen.length - 1]).toBe(before)
  })
})

describe('the layers hidden here', () => {
  it('are away too, each where the stack holds it: beneath the layers that stay as well as above them', () => {
    act(() => root.render(<Probe doc={stack()} />))
    act(() => useUI.getState().setLayersAside(['c', 'not a layer of this stack']))
    expect(away()).toEqual(['c'])
    act(() => useUI.getState().setLayersAside(['d', 'b']))
    act(() => vi.advanceTimersByTime(CUT_MS))
    expect(away()).toEqual(['b', 'd'])
  })

  it('join the layers above the one that look is pinned at, each named once', () => {
    act(() => root.render(<Probe doc={stack()} />))
    act(() => useUI.setState({ layerCutId: 'c' }))
    act(() => useUI.getState().setLayersAside(['b', 'd']))
    expect(away()).toEqual(['b', 'd'])
  })

  it('stay away for as long as a layer takes to come back, in every answer from the one that sees them return', () => {
    act(() => root.render(<Probe doc={stack()} />))
    act(() => useUI.getState().setLayersAside(['b']))
    answers = []
    act(() => useUI.getState().setLayersAside([]))
    expect(answers.length).toBeGreaterThan(0)
    for (const answer of answers) expect(answer).toEqual(['b'])
    act(() => vi.advanceTimersByTime(CUT_MS - 1))
    expect(away()).toEqual(['b'])
    act(() => vi.advanceTimersByTime(1))
    expect(away()).toEqual([])
  })

  it('stay away until a layer that glides back in has landed, and no longer: the frame that finds it landed lets them go', () => {
    act(() => root.render(<Probe doc={stack()} />))
    act(() => useUI.getState().setLayersAside(['b']))
    act(() => {
      useUI.getState().setLayersAside([])
      beginLayerMotion({ travels: [], returns: { layers: ['b'], shapes: ['on b'], height: 900 } }, 1000)
    })
    layerMotionFrame(1000)
    act(() => vi.advanceTimersByTime(CUT_MS))
    expect(away()).toEqual(['b'])
    act(() => void layerMotionFrame(1000 + TRAVEL_MS - 1))
    expect(away()).toEqual(['b'])
    act(() => void layerMotionFrame(1000 + TRAVEL_MS))
    expect(away()).toEqual([])
  })

  it('are let go when a glide is put at its end before its time, as the next layer that comes back does', () => {
    act(() => root.render(<Probe doc={stack()} />))
    act(() => useUI.getState().setLayersAside(['b', 'c']))
    act(() => {
      useUI.getState().setLayersAside(['c'])
      beginLayerMotion({ travels: [], returns: { layers: ['b'], shapes: ['on b'], height: 900 } }, 1000)
    })
    layerMotionFrame(1000)
    act(() => vi.advanceTimersByTime(CUT_MS))
    expect([...away()].sort()).toEqual(['b', 'c'])
    act(() => resetLayerMotion())
    expect(away()).toEqual(['c'])
  })
})
