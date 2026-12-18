// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { made } from '../../threats/testing'
import { BAR, STRENGTHS } from './litReach'
import { REACH_BAR_NAME, REACH_LINE_NAME, ReachMark } from './ReachMark'
import { reachShownBy, showsReach } from './shownReach'
import type { ReachShown } from './shownReach'
import { START_COLOR } from './startMark'

/**
 * The mark of a reach on the stage, with the canvas, the drawn routes and the reading counted: what is drawn
 * for a reach and its steps, and what the mark costs. The lines themselves are the browser's to draw.
 */

interface Drawn {
  name: string
  lineWidth: number
  opacity: number
  color: string
  points: number[][]
}

const stage = vi.hoisted(() => ({ lines: [] as unknown[], routesAsked: 0, readingAsked: 0, routes: new WeakMap<object, unknown>() }))

vi.mock('@react-three/drei', () => ({
  Line: (props: unknown) => {
    stage.lines.push(props)
    return null
  },
}))
vi.mock('../handles/carried', () => ({
  useDrawnRoutes: (doc: { edges: Record<string, unknown> }) => {
    stage.routesAsked++
    const east = [
      { x: 0, y: 0, z: 0 },
      { x: 100, y: 0, z: 0 },
    ]
    // One table of routes a drawing, as the stage keeps it.
    if (!stage.routes.has(doc)) stage.routes.set(doc, new Map(Object.keys(doc.edges).map((id) => [id, { points: east, samples: [] } as unknown as RoutedEdge])))
    return stage.routes.get(doc)
  },
}))
vi.mock('../../threats/reach', async (original) => {
  const real = await original<typeof import('../../threats/reach')>()
  return {
    ...real,
    reachOf: (...asked: Parameters<typeof real.reachOf>) => {
      stage.readingAsked++
      return real.reachOf(...asked)
    },
  }
})

/** Two storeys: a rider asks an api through a gate that checks, the api writes to a store, a kiosk writes to the store past the gate. */
function storeys() {
  const d = made(['vault', 'street'])
  d.shape('rider', 'street', -300, 0)
  d.shape('kiosk', 'street', 300, 0)
  d.shape('gate', 'vault', 1700, 0)
  d.shape('api', 'vault', 2000, 0)
  d.shape('store', 'vault', 2300, 0)
  d.doc.nodes.gate.concept = 'access-policy'
  d.flow('rider', 'gate')
  d.flow('gate', 'api')
  d.flow('api', 'store')
  d.flow('kiosk', 'store')
  return d.doc
}

let root: Root
let host: HTMLElement

/** The lines of the last render, as the canvas was told to draw them. */
const drawn = (): Drawn[] => stage.lines as Drawn[]

function render(): void {
  stage.lines = []
  act(() => root.render(<ReachMark />))
}

/** Lays a set as the commands of the reach do, and says which reach it shows. */
function show(shown: ReachShown, edgeIds: string[]): void {
  stage.lines = []
  act(() => {
    useUI.getState().setStandOut({ nodeIds: [shown.shape], edgeIds, start: shown.shape })
    showsReach(useUI.getState().standOut!, shown)
  })
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useDoc.setState({ doc: storeys() })
  useUI.getState().setStandOut(null)
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  Object.assign(stage, { lines: [], routesAsked: 0, readingAsked: 0 })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the mark of a reach on the stage', () => {
  const TO_STORE: ReachShown = { shape: 'store', way: 'to', upTo: 2, steps: 2 }

  it('lights the flows of the whole reach in the colour of the start, the first step the strongest, with a bar on the flow that a check stopped', () => {
    render()
    show(TO_STORE, [])
    const lines = drawn().filter((line) => line.name === REACH_LINE_NAME)
    expect(lines.map((line) => [line.lineWidth, line.opacity])).toEqual([
      [STRENGTHS[1].px, STRENGTHS[1].strength],
      [STRENGTHS[0].px, STRENGTHS[0].strength],
      [STRENGTHS[0].px, STRENGTHS[0].strength],
    ])
    const bars = drawn().filter((line) => line.name === REACH_BAR_NAME)
    // The reach against the flows met the gate at the end that its flow to the api comes from.
    expect(bars.map((bar) => [bar.lineWidth, bar.opacity, bar.points])).toEqual([
      [
        BAR.px,
        1,
        [
          [BAR.back, 0, BAR.half],
          [BAR.back, 0, -BAR.half],
        ],
      ],
    ])
    expect(drawn()).toHaveLength(4)
    for (const line of drawn()) expect(line).toMatchObject({ color: START_COLOR, depthTest: false, transparent: true })
  })

  it('lights, up to a step, the flows of that many steps and no bar of a check that stands further', () => {
    render()
    show({ ...TO_STORE, upTo: 1 }, [])
    expect(drawn().map((line) => [line.name, line.lineWidth])).toEqual([
      [REACH_LINE_NAME, STRENGTHS[0].px],
      [REACH_LINE_NAME, STRENGTHS[0].px],
    ])
  })

  it('draws nothing while no reach is shown: of no set, and of a set that another view laid', () => {
    render()
    expect(drawn()).toEqual([])
    act(() => useUI.getState().setStandOut({ nodeIds: ['store', 'api'], edgeIds: ['api>store'] }))
    expect(drawn()).toEqual([])
    expect(reachShownBy(useUI.getState().standOut)).toBeUndefined()
  })

  it('goes with the set: Escape, or another set, ends the lines', () => {
    render()
    show(TO_STORE, [])
    expect(drawn()).not.toEqual([])
    stage.lines = []
    act(() => useUI.getState().setStandOut(null))
    expect(drawn()).toEqual([])
    expect(reachShownBy(useUI.getState().standOut)).toBeUndefined()
  })

  it('follows the drawing: a flow drawn while the reach is shown is lit', () => {
    render()
    show(TO_STORE, [])
    const before = drawn().length
    stage.lines = []
    const next = storeys()
    next.edges['rider>store'] = { ...next.edges['kiosk>store'], id: 'rider>store', source: { ...next.edges['kiosk>store'].source, nodeId: 'rider' } }
    act(() => useDoc.setState({ doc: next }))
    expect(drawn()).toHaveLength(before + 1)
  })
})

describe('what the mark of a reach costs', () => {
  it('asks nothing while no reach is shown: no route and no reading, whatever changes on the stage', () => {
    render()
    act(() => useUI.getState().select({ nodeIds: ['api'], edgeIds: [] }))
    act(() => useDoc.setState({ doc: storeys() }))
    act(() => useUI.getState().setStandOut({ nodeIds: ['api'], edgeIds: [] }))
    expect([stage.routesAsked, stage.readingAsked]).toEqual([0, 0])
  })

  it('asks the reading once for a reach that is shown, and once more for each step and each change of the drawing, not for anything else that changes', () => {
    render()
    show({ shape: 'store', way: 'to', upTo: 2, steps: 2 }, [])
    expect(stage.readingAsked).toBe(1)
    act(() => useUI.getState().select({ nodeIds: ['api'], edgeIds: [] }))
    act(() => useUI.getState().setViewMode('2d'))
    render()
    expect(stage.readingAsked).toBe(1)
    show({ shape: 'store', way: 'to', upTo: 1, steps: 2 }, [])
    expect(stage.readingAsked).toBe(2)
    act(() => useDoc.setState({ doc: storeys() }))
    expect(stage.readingAsked).toBe(3)
  })

  it('runs nothing with the frames: no file of the folder asks for a frame', () => {
    const folder = resolve('src/scene/reach')
    const sources = readdirSync(folder).filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file))
    expect(sources).toContain('ReachMark.tsx')
    for (const file of sources) expect(readFileSync(`${folder}/${file}`, 'utf8'), file).not.toMatch(/useFrame|requestAnimationFrame|setInterval/)
  })
})
