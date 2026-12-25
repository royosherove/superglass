// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import type { Op } from '../api/ops'
import { selectedByGoing } from '../commands/selectedByGoing'
import { createDocument } from '../model/defaults'
import { diagramDepth, subDiagramsOf } from '../model/diagrams'
import { LINKED_DIAGRAM_CONCEPT } from '../model/linkedDiagram'
import { startViewOf } from '../model/startView'
import type { ArchDocument, CameraPose } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { startStoreSync } from '../store/sync'
import { useUI } from '../store/uiStore'
import { applyUiAction } from '../remote/uiActions'
import { bridge } from './bridge'
import type { CameraApi } from './bridge'
import { closeDiagram, closeTo, closeToRoot, openDiagramOf, stageContent, useDiagramTransition, whenDiagramSteady } from './diagramTransition'
import { showWay } from './diagramWay'
import { linksAreFollowedBy } from './linkFollower'
import { handToTheStage } from './readersStage'
import { stageView } from './stage/viewState'

const store = () => useDoc.getState()
const ui = () => useUI.getState()
const depth = () => diagramDepth(store().doc)
const toasts = () => ui().toasts.map((t) => t.message)

type Call = [name: string, ...args: unknown[]]

/** A camera that writes down what it is asked to do and reports whatever pose the test gives it. */
function fakeCamera() {
  const calls: Call[] = []
  const state = { pose: poseAt(1) }
  const note =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args])
    }
  const api: CameraApi = {
    setView: note('setView'),
    fit: note('fit'),
    zoomBy: note('zoomBy'),
    zoomTo: note('zoomTo'),
    panBy: note('panBy'),
    orbitBy: note('orbitBy'),
    getPose: () => state.pose,
    setPose: async (...args: unknown[]) => {
      calls.push(['setPose', ...args])
    },
    setInputEnabled: note('setInputEnabled'),
    getZoomPercent: () => 100,
  }
  return { api, calls, state, named: (name: string) => calls.filter((c) => c[0] === name) }
}

function poseAt(n: number): CameraPose {
  return { position: [n, 1000, n], target: [n, 0, n], projection: 'orthographic', zoom: n }
}

let camera = fakeCamera()
let stopSync = () => {}
let layer = ''

/** Adds a shape to the diagram that is open. */
function shape(label: string): string {
  return store().addNode({ layerId: store().doc.layers[0].id, label })
}

beforeAll(() => {
  // Reduced motion: the transitions swap diagrams without the animation, so the tests need no clock.
  window.matchMedia = ((query: string) => ({ matches: true, media: query })) as unknown as typeof window.matchMedia
})

beforeEach(() => {
  store().newDocument('Whole system')
  layer = store().doc.layers[0].id
  useUI.setState({
    selection: { nodeIds: [], edgeIds: [] },
    activeLayerId: layer,
    viewMode: '2d',
    projection: 'perspective',
    focusLayerIds: [],
    ghostLayerIds: [],
    diagramTransition: null,
    toasts: [],
  })
  stopSync = startStoreSync()
  camera = fakeCamera()
  bridge.camera = camera.api
})

afterEach(() => {
  stopSync()
  bridge.camera = null
})

describe('exploding and collapsing', () => {
  it('goes into the diagram of a shape and comes back to the camera as it was, with the shape selected', async () => {
    const a = shape('Pipeline')
    store().createSubDiagram(a)
    camera.state.pose = poseAt(7)
    expect(await openDiagramOf(a)).toBe(true)
    expect(depth()).toBe(1)
    expect(ui().diagramTransition).toBeNull()
    camera.state.pose = poseAt(99)
    expect(await closeDiagram()).toBe(true)
    expect(depth()).toBe(0)
    expect(camera.named('setPose')).toEqual([['setPose', poseAt(7), { animate: false }]])
    expect(ui().selection.nodeIds).toEqual([a])
    expect(await closeDiagram()).toBe(false)
  })

  it('is a going to the shape that a closed diagram folded back into, until the selection is made anew', async () => {
    const a = shape('Pipeline')
    store().createSubDiagram(a)
    await openDiagramOf(a)
    await closeDiagram()
    expect(ui().selection.nodeIds).toEqual([a])
    expect(selectedByGoing(ui().selection)).toBe(true)
    ui().select({ nodeIds: [a] })
    expect(selectedByGoing(ui().selection)).toBe(false)
  })

  it('is no going to a shape that was selected while the camera returned', async () => {
    const a = shape('Pipeline')
    const other = shape('Other')
    store().createSubDiagram(a)
    await openDiagramOf(a)
    camera.api.setPose = async () => ui().select({ nodeIds: [other] })
    await closeDiagram()
    expect(ui().selection.nodeIds).toEqual([other])
    expect(selectedByGoing(ui().selection)).toBe(false)
  })

  it('does not take the selection back from someone who selected something else while the camera returned', async () => {
    const a = shape('Pipeline')
    const other = shape('Other')
    store().createSubDiagram(a)
    await openDiagramOf(a)
    // input is let through as soon as the swap is done: the user clicks another shape during the camera's return
    camera.api.setPose = async () => {
      expect(ui().diagramTransition).toBeNull()
      ui().select({ nodeIds: [other] })
    }
    await closeDiagram()
    expect(ui().selection.nodeIds).toEqual([other])
  })

  it('leaves the view alone when it was changed inside: no pose from the other view is put back', async () => {
    const a = shape('Pipeline')
    store().createSubDiagram(a)
    await openDiagramOf(a)
    ui().setViewMode('3d')
    camera.calls.length = 0
    await closeDiagram()
    expect(camera.named('setPose')).toEqual([])
    expect(camera.named('fit')).toEqual([['fit', 'all', { animate: false }]])
    expect(ui().viewMode).toBe('3d')
    expect(ui().projection).toBe('perspective')
  })

  it('does not put back a 3D pose taken with the other projection', async () => {
    ui().setViewMode('3d')
    const a = shape('Pipeline')
    store().createSubDiagram(a)
    await openDiagramOf(a)
    ui().setProjection('orthographic')
    camera.calls.length = 0
    await closeDiagram()
    expect(camera.named('setPose')).toEqual([])
    expect(ui().projection).toBe('orthographic')

    // in the flat view the projection of the 3D view plays no part
    ui().setViewMode('2d')
    await openDiagramOf(a)
    ui().setProjection('perspective')
    camera.calls.length = 0
    await closeDiagram()
    expect(camera.named('setPose')).toHaveLength(1)
  })

  it('collapses several levels as one move, back to the camera of the level it lands on', async () => {
    const a = shape('Outer')
    camera.state.pose = poseAt(1)
    await openDiagramOf(a)
    const b = shape('Middle')
    camera.state.pose = poseAt(2)
    await openDiagramOf(b)
    const c = shape('Inner')
    camera.state.pose = poseAt(3)
    await openDiagramOf(c)
    shape('Deepest')
    expect(depth()).toBe(3)

    const seen: Array<string | null> = []
    const stop = useUI.subscribe((s, prev) => {
      if (s.diagramTransition !== prev.diagramTransition) seen.push(s.diagramTransition)
    })
    camera.calls.length = 0
    expect(await closeTo(3)).toBe(false)
    expect(await closeTo(1)).toBe(true)
    stop()
    expect(depth()).toBe(1)
    expect(seen).toEqual(['leaving', null])
    expect(camera.named('setPose')).toEqual([['setPose', poseAt(2), { animate: false }]])
    expect(ui().selection.nodeIds).toEqual([b])

    await closeToRoot()
    expect(depth()).toBe(0)
    expect(camera.named('setPose')[1]).toEqual(['setPose', poseAt(1), { animate: false }])
    expect(ui().selection.nodeIds).toEqual([a])
    // everything drawn on the way is still there
    expect(Object.keys(subDiagramsOf(store().doc))).toHaveLength(3)
  })
})

describe('the view a diagram inside was left in', () => {
  /** Where the stand-in camera stands once it has framed something. */
  const FRAMED = poseAt(0)

  beforeEach(() => {
    camera.api.fit = (...args: unknown[]) => {
      camera.calls.push(['fit', ...args])
      camera.state.pose = FRAMED
    }
  })

  /** A shape with a diagram inside, gone into and left again with the camera at `left`. */
  async function leftAt(left: CameraPose): Promise<string> {
    const a = shape('Pipeline')
    store().createSubDiagram(a)
    await openDiagramOf(a)
    camera.state.pose = left
    await closeDiagram()
    camera.calls.length = 0
    return a
  }

  it('comes back where the diagram is opened `asLeft`: framed whole first, as always, then the camera as a collapse left it', async () => {
    const a = await leftAt(poseAt(42))
    expect(await openDiagramOf(a, { asLeft: true })).toBe(true)
    expect(camera.calls.filter(([name]) => name === 'fit' || name === 'setPose')).toEqual([
      ['fit', 'all', { animate: false }],
      ['setPose', poseAt(42), { animate: false }],
    ])
  })

  it('is not handed to the camera where it is the framing just made: a pose sets the zoom’s read-out anew, and a view nobody moved keeps the framing’s', async () => {
    // The same eye on the same line of sight: the point it turns about has slid along it since, as the rig slides it.
    const a = await leftAt({ ...FRAMED, target: [0, 400, 0] })
    await openDiagramOf(a, { asLeft: true })
    expect([camera.named('setPose'), camera.named('fit')]).toEqual([[], [['fit', 'all', { animate: false }]]])
  })

  it('is not given to an opening that does not ask: everything in frame, as always', async () => {
    const a = await leftAt(poseAt(42))
    await openDiagramOf(a)
    expect([camera.named('setPose'), camera.named('fit')]).toEqual([[], [['fit', 'all', { animate: false }]]])
  })

  it('is not put back where the stage is looked at another way since (flat, then 3D): everything in frame', async () => {
    const a = await leftAt(poseAt(42))
    useUI.setState({ viewMode: '3d' })
    await openDiagramOf(a, { asLeft: true })
    expect([camera.named('setPose'), camera.named('fit')]).toEqual([[], [['fit', 'all', { animate: false }]]])
  })

  it('is the last one: a second leaving takes the place of the first', async () => {
    const a = await leftAt(poseAt(42))
    await openDiagramOf(a)
    camera.state.pose = poseAt(43)
    await closeDiagram()
    camera.calls.length = 0
    await openDiagramOf(a, { asLeft: true })
    expect(camera.named('setPose')).toEqual([['setPose', poseAt(43), { animate: false }]])
  })

  it('is kept of every diagram one collapse leaves: the open one as the camera stood, one above it as it was left for the one inside', async () => {
    const a = shape('Outer')
    await openDiagramOf(a)
    const b = shape('Middle')
    camera.state.pose = poseAt(2)
    await openDiagramOf(b)
    shape('Inner')
    camera.state.pose = poseAt(3)
    await closeToRoot()
    camera.calls.length = 0
    await openDiagramOf(a, { asLeft: true })
    await openDiagramOf(b, { asLeft: true })
    expect(camera.named('setPose')).toEqual([
      ['setPose', poseAt(2), { animate: false }],
      ['setPose', poseAt(3), { animate: false }],
    ])
  })

  it('is dropped with the drawing: another drawing whose shape has the same id opens with everything in frame', async () => {
    const a = await leftAt(poseAt(42))
    const first = store().doc
    store().setDocument({ ...first, id: 'another-drawing' })
    await openDiagramOf(a)
    await closeDiagram()
    store().setDocument(first)
    camera.calls.length = 0
    await openDiagramOf(a, { asLeft: true })
    expect([camera.named('setPose'), camera.named('fit')]).toEqual([[], [['fit', 'all', { animate: false }]]])
  })
})

describe('asking for the next one before the last has settled', () => {
  /** A camera whose moves stay in flight until a newer move ends them, as the rig's do, or the test lets them arrive. */
  function slowCamera() {
    let arrive = () => {}
    const end = () => {
      arrive()
      arrive = () => {}
    }
    camera.api.setPose = (...args: unknown[]) => {
      camera.calls.push(['setPose', ...args])
      end()
      return new Promise<void>((resolve) => {
        arrive = resolve
      })
    }
    camera.api.fit = (...args: unknown[]) => {
      camera.calls.push(['fit', ...args])
      end()
    }
    return { arrive: end }
  }
  const moment = () => new Promise((resolve) => setTimeout(resolve, 10))

  it('goes up another level while the camera is still on its way back from the last collapse', async () => {
    const a = shape('Outer')
    camera.state.pose = poseAt(1)
    await openDiagramOf(a)
    const b = shape('Middle')
    camera.state.pose = poseAt(2)
    await openDiagramOf(b)
    shape('Inner')
    const flight = slowCamera()
    camera.calls.length = 0

    const first = closeDiagram()
    await moment()
    expect(depth()).toBe(1)
    expect(ui().diagramTransition).toBeNull()
    expect(useDiagramTransition.getState().steady).toBe(false)

    // Esc again, with the camera somewhere along the way
    camera.state.pose = poseAt(99)
    const second = closeDiagram()
    await moment()
    expect(depth()).toBe(0)
    expect(await first).toBe(true)
    expect(camera.named('setPose')).toEqual([
      ['setPose', poseAt(2), { animate: false }],
      ['setPose', poseAt(1), { animate: false }],
    ])
    // the collapse that was overtaken selects nothing: its shape is not on the stage any more
    expect(ui().selection.nodeIds).toEqual([])
    flight.arrive()
    expect(await second).toBe(true)
    expect(ui().selection.nodeIds).toEqual([a])
    expect(ui().diagramTransition).toBeNull()
    expect(useDiagramTransition.getState()).toEqual({ veil: false, steady: true })
  })

  it('opens another shape while the camera is on its way back, and returns from it to where the camera was heading', async () => {
    const a = shape('Pipeline')
    const b = shape('Build')
    store().createSubDiagram(a)
    store().createSubDiagram(b)
    camera.state.pose = poseAt(7)
    await openDiagramOf(a)
    const flight = slowCamera()

    const closing = closeDiagram()
    await moment()
    expect(depth()).toBe(0)
    // half-way back, the other shape is opened
    camera.state.pose = poseAt(99)
    const opening = openDiagramOf(b)
    expect(await closing).toBe(true)
    expect(await opening).toBe(true)
    expect(depth()).toBe(1)
    expect(store().doc.openDiagramId).toBe(store().doc.trail?.[0].nodes[b].explodesTo)
    // the collapse that was overtaken did not select the shape it came out of under the new diagram
    expect(ui().selection.nodeIds).toEqual([])

    camera.calls.length = 0
    const back = closeDiagram()
    await moment()
    flight.arrive()
    expect(await back).toBe(true)
    expect(camera.named('setPose')).toEqual([['setPose', poseAt(7), { animate: false }]])
    expect(ui().selection.nodeIds).toEqual([b])
    expect(useDiagramTransition.getState()).toEqual({ veil: false, steady: true })
  })

  it('still refuses a second one while the veil is down: the stage is between two diagrams', async () => {
    const a = shape('Pipeline')
    const b = shape('Build')
    store().createSubDiagram(a)
    store().createSubDiagram(b)
    const opening = openDiagramOf(a)
    expect(ui().diagramTransition).toBe('entering')
    expect(await openDiagramOf(b)).toBe(false)
    expect(await closeDiagram()).toBe(false)
    expect(await opening).toBe(true)
    expect(store().doc.openDiagramId).toBe(store().doc.trail?.[0].nodes[a].explodesTo)
  })

  describe('with the animation running', () => {
    let reduced = window.matchMedia
    beforeEach(() => {
      reduced = window.matchMedia
      window.matchMedia = ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia
      // Frames on the clock the code reads (`performance.now()`), as a browser's are.
      vi.stubGlobal('requestAnimationFrame', (tick: FrameRequestCallback) => setTimeout(() => tick(performance.now()), 4))
    })
    afterEach(() => {
      vi.unstubAllGlobals()
      window.matchMedia = reduced
    })

    it('comes straight back out when asked while the diagram is still bursting open', async () => {
      const a = shape('Pipeline')
      store().createSubDiagram(a)
      camera.state.pose = poseAt(7)
      const veilLifted = new Promise<void>((resolve) => {
        const stop = useUI.subscribe((state, prev) => {
          if (prev.diagramTransition !== 'entering' || state.diagramTransition !== null) return
          stop()
          resolve()
        })
      })
      const opening = openDiagramOf(a)
      try {
        // the veil has just lifted: the diagram is on the stage, at the size its burst starts from
        await veilLifted
        expect(depth()).toBe(1)
        expect(stageContent.scale).toBeLessThan(1)

        camera.calls.length = 0
        expect(await closeDiagram()).toBe(true)
        expect(await opening).toBe(true)
        expect(depth()).toBe(0)
        expect(camera.named('setPose')).toEqual([['setPose', poseAt(7), { animate: true }]])
        expect(ui().selection.nodeIds).toEqual([a])
        expect(stageContent.scale).toBe(1)
        expect(ui().diagramTransition).toBeNull()
        expect(useDiagramTransition.getState()).toEqual({ veil: false, steady: true })
      } finally {
        // whatever happened, nothing is left running for the tests that follow
        await opening
        await whenDiagramSteady()
      }
    }, 20_000)

    describe('on the way to the whole diagram in frame', () => {
      const framed = poseAt(50)
      const closeUp = poseAt(60)

      /** A slow camera that is where a fit at once puts it, as the rig is: on the whole diagram, or close to a shape. */
      function fittingCamera() {
        const flight = slowCamera()
        const fit = camera.api.fit
        camera.api.fit = (what, opts) => {
          fit(what, opts)
          if (opts?.animate === false) camera.state.pose = what === 'all' ? framed : closeUp
        }
        return flight
      }

      /** Resolves when the veil of the move that is running lifts. */
      const veilLifts = () =>
        new Promise<void>((resolve) => {
          const stop = useUI.subscribe((state, prev) => {
            if (prev.diagramTransition === null || state.diagramTransition !== null) return
            stop()
            resolve()
          })
        })

      /** Runs a move without its animation: these tests are about the way out, and getting there need not take time. */
      async function without<T>(motion: () => Promise<T>): Promise<T> {
        const moving = window.matchMedia
        window.matchMedia = reduced
        try {
          return await motion()
        } finally {
          window.matchMedia = moving
        }
      }

      it('a shape opened meanwhile, after the view was changed inside, comes back to the diagram in frame', async () => {
        const a = shape('Pipeline')
        const b = shape('Build')
        store().createSubDiagram(a)
        store().createSubDiagram(b)
        camera.state.pose = poseAt(7)
        await without(() => openDiagramOf(a))
        ui().setViewMode('3d')
        const flight = fittingCamera()
        camera.calls.length = 0
        const running: Array<Promise<boolean>> = []
        try {
          const closing = closeDiagram()
          running.push(closing)
          await veilLifts()
          expect(depth()).toBe(0)
          // no pose from the flat view: out of the shape, toward the whole diagram as the 3D view frames it
          expect(camera.calls).toEqual([
            ['fit', 'all', { animate: false }],
            ['fit', [a], { animate: false, padding: 0.35 }],
            ['setPose', framed, { animate: true }],
          ])
          expect(ui().viewMode).toBe('3d')

          // somewhere along the way the other shape is opened
          camera.state.pose = poseAt(99)
          const opening = openDiagramOf(b)
          running.push(opening)
          expect(await closing).toBe(true)
          expect(await opening).toBe(true)
          expect(depth()).toBe(1)

          // leaving it goes to the diagram in frame, not to the point the camera had reached
          camera.calls.length = 0
          const back = closeDiagram()
          running.push(back)
          await veilLifts()
          flight.arrive()
          expect(await back).toBe(true)
          expect(camera.named('setPose')).toEqual([['setPose', framed, { animate: true }]])
          expect(ui().viewMode).toBe('3d')
          expect(ui().selection.nodeIds).toEqual([b])
          expect(useDiagramTransition.getState()).toEqual({ veil: false, steady: true })
        } finally {
          flight.arrive()
          await Promise.allSettled(running)
          await whenDiagramSteady()
        }
      }, 20_000)

      it('the same when nothing is remembered of the level, and a capture begun meanwhile gets the diagram in frame', async () => {
        const a = shape('Pipeline')
        const b = shape('Build')
        store().createSubDiagram(a)
        store().createSubDiagram(b)
        await without(async () => {
          await openDiagramOf(a)
          await closeDiagram()
        })
        // as a document does that opens inside one of its diagrams: no explode went before
        store().enterDiagram(a)
        const flight = fittingCamera()
        camera.calls.length = 0
        const running: Array<Promise<boolean>> = []
        try {
          const closing = closeDiagram()
          running.push(closing)
          await veilLifts()
          expect(camera.calls).toEqual([
            ['fit', 'all', { animate: false }],
            ['fit', [a], { animate: false, padding: 0.35 }],
            ['setPose', framed, { animate: true }],
          ])
          expect(useDiagramTransition.getState().steady).toBe(false)

          // a capture: the camera is put where it was going, at once
          ui().setExporting(true)
          expect(camera.named('setPose')[1]).toEqual(['setPose', framed, { animate: false }])
          ui().setExporting(false)
          expect(await closing).toBe(true)
          expect(ui().selection.nodeIds).toEqual([a])

          // and a shape opened during a second such flight remembers the diagram in frame
          store().enterDiagram(a)
          const again = closeDiagram()
          running.push(again)
          await veilLifts()
          camera.state.pose = poseAt(99)
          const opening = openDiagramOf(b)
          running.push(opening)
          expect(await again).toBe(true)
          expect(await opening).toBe(true)
          camera.calls.length = 0
          const back = closeDiagram()
          running.push(back)
          await veilLifts()
          flight.arrive()
          expect(await back).toBe(true)
          expect(camera.named('setPose')).toEqual([['setPose', framed, { animate: true }]])
          expect(useDiagramTransition.getState()).toEqual({ veil: false, steady: true })
        } finally {
          flight.arrive()
          await Promise.allSettled(running)
          await whenDiagramSteady()
        }
      }, 20_000)
    })
  })
})

describe('a Diagram shape, which links to another diagram of the workspace', () => {
  const sheet = (): string => store().addNode({ layerId: store().doc.layers[0].id, concept: LINKED_DIAGRAM_CONCEPT })
  const follow = vi.fn(async () => undefined)
  beforeEach(() => {
    follow.mockClear()
    linksAreFollowedBy(follow)
  })

  it('has its link followed where another shape would be exploded, and gets no diagram inside', async () => {
    const a = sheet()
    const steps = store().past.length
    expect(await openDiagramOf(a)).toBe(false)
    expect(follow.mock.calls).toEqual([[store().doc.nodes[a]]])
    expect([depth(), subDiagramsOf(store().doc), store().past.length]).toEqual([0, {}, steps])
  })

  it('is left as it is by whoever only goes into a diagram that is there', async () => {
    expect(await openDiagramOf(sheet(), { create: false })).toBe(false)
    expect(follow).not.toHaveBeenCalled()
  })

  it('is exploded as any shape is once a person has given it a diagram inside', async () => {
    const a = sheet()
    store().createSubDiagram(a)
    expect(await openDiagramOf(a)).toBe(true)
    expect([depth(), follow.mock.calls]).toEqual([1, []])
  })
})

describe('a stray explode', () => {
  it('leaves nothing behind: no diagram, no undo step, no unsaved changes', async () => {
    const a = shape('New PR')
    store().markSaved()
    const steps = store().past.length
    await openDiagramOf(a)
    expect(depth()).toBe(1)
    expect(Object.keys(subDiagramsOf(store().doc))).toHaveLength(1)
    await closeDiagram()
    expect(subDiagramsOf(store().doc)).toEqual({})
    expect(store().doc.nodes[a].explodesTo).toBeUndefined()
    expect(store().past.length).toBe(steps)
    expect(store().dirty).toBe(false)
    expect(ui().selection.nodeIds).toEqual([a])
  })

  it('keeps the diagram once something was drawn in it', async () => {
    const a = shape('New PR')
    await openDiagramOf(a)
    shape('Review')
    await closeDiagram()
    expect(Object.keys(subDiagramsOf(store().doc))).toHaveLength(1)
    expect(store().doc.nodes[a].explodesTo).toBeDefined()
  })

  it('keeps an empty diagram the shape was given on purpose before the visit', async () => {
    const a = shape('New PR')
    store().createSubDiagram(a)
    await openDiagramOf(a)
    await closeDiagram()
    expect(Object.keys(subDiagramsOf(store().doc))).toHaveLength(1)
  })
})

describe('undo and redo across diagrams', () => {
  /** A shape with a diagram in which one shape was moved; the stage is back at the root afterwards. */
  async function editedInside() {
    const a = shape('Pipeline')
    await openDiagramOf(a)
    const inner = shape('Package')
    store().updateNode(inner, { position: { x: 50 } })
    await closeDiagram()
    useUI.setState({ toasts: [] })
    camera.calls.length = 0
    return { a, inner }
  }

  it('undoing a change made inside a shape shows that diagram, framed, and says so', async () => {
    const { inner } = await editedInside()
    camera.state.pose = poseAt(42)
    store().undo()
    expect(depth()).toBe(1)
    expect(store().doc.nodes[inner].position.x).toBe(0)
    expect(camera.named('fit')).toEqual([['fit', 'all', { animate: false }]])
    expect(toasts()).toEqual(['Undid a change in Inside Pipeline.'])
    expect(ui().diagramTransition).toBeNull()
    // Esc from there returns to the view the undo was pressed in
    await closeDiagram()
    expect(camera.named('setPose')).toEqual([['setPose', poseAt(42), { animate: false }]])
  })

  it('redoing it goes back to where the user was, and names the diagram the change is in', async () => {
    await editedInside()
    camera.state.pose = poseAt(42)
    store().undo()
    useUI.setState({ toasts: [] })
    camera.calls.length = 0
    store().redo()
    expect(depth()).toBe(0)
    expect(toasts()).toEqual(['Redid a change in Inside Pipeline.'])
    // back up to a level it knows: the camera returns to where it was there
    expect(camera.named('setPose')).toEqual([['setPose', poseAt(42), { animate: false }]])
  })

  it('says so when the step changes a diagram that is out of sight, and stays put', async () => {
    const { inner } = await editedInside()
    store().undo()
    await closeDiagram()
    useUI.setState({ toasts: [] })
    camera.calls.length = 0
    store().redo()
    expect(depth()).toBe(0)
    expect(subDiagramsOf(store().doc)[store().doc.nodes[Object.keys(store().doc.nodes)[0]].explodesTo!].nodes[inner].position.x).toBe(50)
    expect(toasts()).toEqual(['Redid a change in Inside Pipeline.'])
    expect(camera.calls).toEqual([])
  })

  it('says nothing about a step on the diagram that is on the stage', () => {
    const a = shape('Box')
    store().updateNode(a, { label: 'Renamed' })
    store().undo()
    store().redo()
    expect(toasts()).toEqual([])
    expect(camera.calls).toEqual([])
  })

  it('says so when the step changed no diagram at all (the spread, the background) and the stage moved', async () => {
    const a = shape('Pipeline')
    store().createSubDiagram(a)
    store().updateSettings({ layerSpacing: 340 })
    await openDiagramOf(a)
    useUI.setState({ toasts: [] })
    store().undo()
    expect(depth()).toBe(0)
    expect(store().doc.settings.layerSpacing).not.toBe(340)
    expect(toasts()).toEqual(['Undid a change to the whole document.'])
    // with the same diagram staying on the stage, such a step speaks for itself
    await whenDiagramSteady()
    store().updateSettings({ showGrid: !store().doc.settings.showGrid })
    useUI.setState({ toasts: [] })
    store().undo()
    store().redo()
    expect(depth()).toBe(0)
    expect(toasts()).toEqual([])
  })

  it('names the diagram inside a shape when the step gave it another name', async () => {
    const a = shape('Pipeline')
    const diagram = store().createSubDiagram(a)!
    store().renameSubDiagram(diagram, 'Delivery')
    store().undo()
    expect(toasts()).toEqual(['Undid a change in Inside Pipeline.'])
  })

  it('remembers where the camera was heading when a step comes while it is still on its way back', async () => {
    const a = shape('Pipeline')
    camera.state.pose = poseAt(7)
    await openDiagramOf(a)
    shape('Package')
    // the camera's way back stays in flight until the test lets it arrive
    let arrive = () => {}
    const setPose = camera.api.setPose
    camera.api.setPose = (...args: unknown[]) => {
      camera.calls.push(['setPose', ...args])
      return new Promise<void>((resolve) => {
        arrive = resolve
      })
    }
    camera.calls.length = 0
    const closing = closeDiagram()
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(depth()).toBe(0)
    expect(ui().diagramTransition).toBeNull()
    expect(useDiagramTransition.getState().steady).toBe(false)
    expect(camera.named('setPose')).toEqual([['setPose', poseAt(7), { animate: false }]])

    // half-way back (the close-up on the shape): undo takes the stage into the pipeline again
    camera.state.pose = poseAt(99)
    store().undo()
    expect(depth()).toBe(1)
    arrive()
    await closing
    await whenDiagramSteady()
    expect(useDiagramTransition.getState().steady).toBe(true)

    // leaving it returns to where the user was at the root, not to the point along the way
    camera.api.setPose = setPose
    camera.calls.length = 0
    await closeDiagram()
    expect(depth()).toBe(0)
    expect(camera.named('setPose')).toEqual([['setPose', poseAt(7), { animate: false }]])
  })

  it('finishes what is left of a collapse at once when a capture begins, so the picture is the diagram at rest', async () => {
    const a = shape('Pipeline')
    store().createSubDiagram(a)
    camera.state.pose = poseAt(7)
    await openDiagramOf(a)
    let arrive = () => {}
    camera.api.setPose = (...args: unknown[]) => {
      camera.calls.push(['setPose', ...args])
      // as the rig does: a newer move ends the one in flight
      arrive()
      return new Promise<void>((resolve) => {
        arrive = resolve
      })
    }
    camera.calls.length = 0
    const closing = closeDiagram()
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(useDiagramTransition.getState().steady).toBe(false)
    expect(camera.named('setPose')).toHaveLength(1)

    ui().setExporting(true)
    expect(camera.named('setPose')[1]).toEqual(['setPose', poseAt(7), { animate: false }])
    expect(await closing).toBe(true)
    expect(useDiagramTransition.getState().steady).toBe(true)
    ui().setExporting(false)

    // nothing is moved for a capture that begins while the stage is at rest
    camera.calls.length = 0
    ui().setExporting(true)
    ui().setExporting(false)
    expect(camera.calls).toEqual([])
    arrive()
  })

  it('undoing the creation of the diagram that is open goes back up to the shape', async () => {
    const a = shape('New PR')
    camera.state.pose = poseAt(5)
    await openDiagramOf(a)
    camera.calls.length = 0
    store().undo()
    expect(depth()).toBe(0)
    expect(subDiagramsOf(store().doc)).toEqual({})
    expect(camera.named('setPose')).toEqual([['setPose', poseAt(5), { animate: false }]])
    // the shape is selected once the camera is back
    await whenDiagramSteady()
    expect(ui().selection.nodeIds).toEqual([a])
    expect(toasts()).toEqual(['Undid a change in Whole system.'])
  })

  it('an undo that goes back up to the shape selects it and is no going', async () => {
    const a = shape('New PR')
    await openDiagramOf(a)
    store().undo()
    await whenDiagramSteady()
    expect(ui().selection.nodeIds).toEqual([a])
    expect(selectedByGoing(ui().selection)).toBe(false)
  })
})

describe('the start view of a diagram inside a shape', () => {
  /** A view from the side through a lens: the 3D view's. */
  const IN_3D: CameraPose = { position: [300, 200, 300], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
  const moves = () => camera.calls.filter(([name]) => name === 'fit' || name === 'setPose')

  /** A shape whose diagram inside has a saved view at `pose` as its start view; the stage is back at the top. */
  function withStartView(pose: CameraPose): string {
    const a = shape('Pipeline')
    store().createSubDiagram(a)
    store().enterDiagram(a)
    store().setStartView(store().saveView('Close up', pose))
    store().exitDiagram()
    camera.calls.length = 0
    return a
  }

  it('is where a person’s press shows the diagram: framed whole first, as always, then the camera in the start view, at once', async () => {
    const a = withStartView(poseAt(7))
    expect(await openDiagramOf(a, { fromStart: true })).toBe(true)
    expect(moves()).toEqual([
      ['fit', 'all', { animate: false }],
      ['setPose', poseAt(7), { animate: false }],
    ])
    expect(ui().viewMode).toBe('2d')
  })

  it('takes the stage to the view’s own mode: a start view in 3D turns a flat stage, and the camera is asked once', async () => {
    const a = withStartView(IN_3D)
    await openDiagramOf(a, { fromStart: true })
    expect(ui().viewMode).toBe('3d')
    expect(camera.named('setPose')).toEqual([['setPose', IN_3D, { animate: false }]])
  })

  it('is not asked of a diagram that has none: everything in frame, as always', async () => {
    const a = shape('Pipeline')
    store().createSubDiagram(a)
    camera.calls.length = 0
    await openDiagramOf(a, { fromStart: true })
    expect(moves()).toEqual([['fit', 'all', { animate: false }]])
  })

  it('is not shown on a way that does not ask for it: a program, a film, a run and a way back enter as they did', async () => {
    const a = withStartView(IN_3D)
    await openDiagramOf(a, { create: false })
    expect(moves()).toEqual([['fit', 'all', { animate: false }]])
    expect(ui().viewMode).toBe('2d')
  })

  it('gives way to the view a collapse left, where that is taken', async () => {
    // The stand-in camera stands at the framing once it has framed something, as the rig's does.
    camera.api.fit = (...args: unknown[]) => {
      camera.calls.push(['fit', ...args])
      camera.state.pose = poseAt(0)
    }
    const a = withStartView(poseAt(7))
    await openDiagramOf(a, { fromStart: true })
    camera.state.pose = poseAt(42)
    await closeDiagram()
    camera.calls.length = 0
    await openDiagramOf(a, { asLeft: true, fromStart: true })
    expect(moves()).toEqual([
      ['fit', 'all', { animate: false }],
      ['setPose', poseAt(42), { animate: false }],
    ])
  })

  describe('and the way back up, where it turned the stage to its own mode', () => {
    /** Where the person's camera stands at the top, on a flat stage, before they go inside. */
    const AT_THE_TOP = poseAt(7)
    const FRAMED_WHOLE = [['fit', 'all', { animate: false }]]

    /** Inside `a` by a person's press, from the camera at `left`; the camera has moved inside since. */
    async function inside(a: string, left = AT_THE_TOP): Promise<void> {
      camera.state.pose = left
      await openDiagramOf(a, { fromStart: true })
      camera.state.pose = poseAt(99)
      camera.calls.length = 0
    }

    it.each<[string, () => Promise<unknown>]>([
      ['Esc and "Go back up"', () => closeDiagram()],
      ['a press on the place line', () => closeTo(0)],
      ['Back, to the place before', () => showWay([])],
    ])('%s puts the top back flat, with the camera where the person left it', async (_way, up) => {
      await inside(withStartView(IN_3D))
      expect(ui().viewMode).toBe('3d')
      await up()
      expect([depth(), ui().viewMode]).toEqual([0, '2d'])
      expect(moves()).toEqual([['setPose', AT_THE_TOP, { animate: false }]])
    })

    it('puts the projection of the 3D view back too, where the start view turned that', async () => {
      // As the rig does: a pose that is taken in 3D brings its projection, and the camera says so.
      camera.api.setPose = async (...args: unknown[]) => {
        camera.calls.push(['setPose', ...args])
        useUI.setState({ projection: (args[0] as CameraPose).projection })
      }
      useUI.setState({ viewMode: '3d' })
      const left: CameraPose = { position: [5, 400, 700], target: [5, 0, 5], projection: 'perspective', zoom: 1 }
      await inside(withStartView({ ...IN_3D, projection: 'orthographic' }), left)
      expect(ui().projection).toBe('orthographic')
      await closeDiagram()
      expect([ui().viewMode, ui().projection]).toEqual(['3d', 'perspective'])
      expect(moves()).toEqual([['setPose', left, { animate: false }]])
    })

    it('puts each level back in its own mode on a way up through two start views: 3D inside the first shape, flat at the top', async () => {
      const INSIDE_THE_FIRST: CameraPose = { position: [40, 300, 500], target: [40, 0, 40], projection: 'perspective', zoom: 1 }
      camera.state.pose = AT_THE_TOP
      await openDiagramOf(withStartView(IN_3D), { fromStart: true })
      const second = withStartView(poseAt(3))
      await inside(second, INSIDE_THE_FIRST)
      expect([depth(), ui().viewMode]).toEqual([2, '2d'])
      await closeDiagram()
      expect([depth(), ui().viewMode]).toEqual([1, '3d'])
      expect(moves()).toEqual([['setPose', INSIDE_THE_FIRST, { animate: false }]])
      camera.calls.length = 0
      await closeDiagram()
      expect([depth(), ui().viewMode]).toEqual([0, '2d'])
      expect(moves()).toEqual([['setPose', AT_THE_TOP, { animate: false }]])
    })

    it('puts the top back from two levels down in one move, where the start view of the diagram left turned the mode', async () => {
      const first = shape('Pipeline')
      store().createSubDiagram(first)
      camera.state.pose = AT_THE_TOP
      await openDiagramOf(first, { fromStart: true })
      await inside(withStartView(IN_3D), poseAt(8))
      expect([depth(), ui().viewMode]).toEqual([2, '3d'])
      await closeToRoot()
      expect([depth(), ui().viewMode]).toEqual([0, '2d'])
      expect(moves()).toEqual([['setPose', AT_THE_TOP, { animate: false }]])
    })

    it.each<[string, () => unknown]>([
      ['a person, to the other mode and back', () => (ui().setViewMode('2d'), ui().setViewMode('3d'))],
      ['a person, to the other projection', () => ui().setProjection('orthographic')],
      ['an agent, by the action that asks for a view mode, to the other and back', async () => (await applyUiAction({ type: 'view', mode: '2d' }), await applyUiAction({ type: 'view', mode: '3d' }))],
    ])('leaves the stage in the mode that somebody turned it to inside (%s): the top is framed whole, as always', async (_who, turned) => {
      await inside(withStartView(IN_3D))
      await turned()
      camera.calls.length = 0
      await closeDiagram()
      expect([depth(), ui().viewMode]).toEqual([0, '3d'])
      expect(moves()).toEqual(FRAMED_WHOLE)
    })

    it('is let go with the drawing: another drawing that takes the stage standing inside a shape goes back up framed whole, in the mode the stage is in', async () => {
      await inside(withStartView(IN_3D))
      store().setDocument({ ...store().doc, id: 'another-drawing' })
      camera.calls.length = 0
      await closeDiagram()
      expect([depth(), ui().viewMode]).toEqual([0, '3d'])
      expect(moves()).toEqual(FRAMED_WHOLE)
    })

    it('is not what Undo does where a step lands a level up: the mode stands and the diagram is framed whole, as it was before', async () => {
      await inside(withStartView(IN_3D))
      while (depth() > 0) store().undo()
      await whenDiagramSteady()
      expect(ui().viewMode).toBe('3d')
      expect(moves()).toEqual(FRAMED_WHOLE)
    })
  })
})

describe('a start view inside a shape that shows nothing of its diagram', () => {
  const INSIDE = 'g1'
  const moves = () => camera.calls.filter(([name]) => name === 'fit' || name === 'setPose')
  const startView = () => startViewOf(store().doc.views)

  /** A shape whose diagram inside holds two shapes, some 420 units apart. */
  const DRAWN: Op[] = [
    { op: 'addShape', id: 'api', label: 'API', position: { x: 0, z: 0 } },
    { op: 'createSubDiagram', shape: 'api', name: 'Inside the API' },
    { op: 'addShape', id: 'reads', label: 'Reads', diagram: INSIDE, position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'writes', label: 'Writes', diagram: INSIDE, position: { x: 420, z: 180 } },
  ]
  const FRONT: CameraPose = { position: [0, 300, 900], target: [0, 0, 0], projection: 'perspective', zoom: 1 }

  /** Poses that an operation and the file's reader both take, of which a stage of 1280 by 720 would show none of the two shapes, or both as a speck. */
  const SHOWS_NOTHING: Array<[string, CameraPose]> = [
    ['in 3D, the camera and its target at the two ends of the bound', { position: [1e7, 1e7, 1e7], target: [-1e7, -1e7, -1e7], projection: 'perspective', zoom: 1 }],
    ['flat, nine million units away', { position: [9e6, 9e6 + 500, 9e6], target: [9e6, 9e6, 9e6], projection: 'orthographic', zoom: 1 }],
    ['flat, at the least zoom', { position: [0, 500, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 0.0001 }],
  ]
  /** Poses as strange that show a shape of the diagram: a person may look at one shape close, or from below. */
  const SHOWS_A_SHAPE: Array<[string, CameraPose]> = [
    ['in 3D, the camera a hair from its target', { position: [0, 5e-324, 0], target: [0, 0, 0], projection: 'perspective', zoom: 1 }],
    ['flat, at the most zoom', { position: [0, 500, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1_000_000 }],
    ['in 3D, from under the ground', { position: [0, -500, 0], target: [0, 0, 0], projection: 'perspective', zoom: 1 }],
    ['from under the ground through a flat lens', { position: [0, -500, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 }],
  ]

  const byAnOperation = (pose: CameraPose): ArchDocument =>
    applyOps(createDocument('Drawing'), [...DRAWN, { op: 'saveView', diagram: INSIDE, name: 'Opens here', start: true, ...pose } as Op]).doc
  const byAFile = (pose: CameraPose): ArchDocument => {
    const file = JSON.parse(serializeDocument(byAnOperation(FRONT)))
    file.diagrams[INSIDE].views[0].pose = pose
    return parseDocument(file).doc
  }

  beforeEach(() => {
    // The stage has a size, as on a page: what a view would show is reckoned in its pixels.
    bridge.store = { getState: () => ({ size: { width: 1280, height: 720 }, invalidate: () => {} }) } as unknown as typeof bridge.store
  })

  afterEach(() => {
    bridge.store = null
  })

  describe.each([
    ['an operation', byAnOperation],
    ['a file', byAFile],
  ] as const)('laid by %s', (_who, laid) => {
    it.each(SHOWS_NOTHING)('%s: a person’s press keeps the framing and the stage’s mode, and the saved view stays as it was laid', async (_what, pose) => {
      store().setDocument(laid(pose))
      camera.calls.length = 0
      expect(await openDiagramOf('api', { fromStart: true })).toBe(true)
      expect(moves()).toEqual([['fit', 'all', { animate: false }]])
      expect(ui().viewMode).toBe('2d')
      expect(startView()).toMatchObject({ name: 'Opens here', start: true, pose })
    })

    it.each(SHOWS_A_SHAPE)('%s: a person’s press shows the diagram from it', async (_what, pose) => {
      store().setDocument(laid(pose))
      camera.calls.length = 0
      await openDiagramOf('api', { fromStart: true })
      expect(camera.named('setPose')).toEqual([['setPose', pose, { animate: false }]])
    })
  })

  it('is shown where the diagram has no shape to hold it against: the view says how an empty diagram opens', async () => {
    const doc = applyOps(createDocument('Drawing'), [...DRAWN.slice(0, 2), { op: 'saveView', diagram: INSIDE, name: 'Opens here', start: true, ...SHOWS_NOTHING[1][1] } as Op]).doc
    store().setDocument(doc)
    camera.calls.length = 0
    await openDiagramOf('api', { fromStart: true })
    expect(camera.named('setPose')).toEqual([['setPose', SHOWS_NOTHING[1][1], { animate: false }]])
  })
})

describe('a drawing that is framed close, whose frame has changed its size while its reader was inside a shape', () => {
  const { width } = stageView
  afterEach(() => {
    stageView.width = width
    handToTheStage({ close: undefined })
  })

  it.each([
    ['is framed whole as they come out', true, 640, 0],
    ['is shown from where they left it in a frame of the same size', true, width, 1],
    ['is shown from where they left it where nothing asked for a close framing', false, 640, 1],
  ])('%s', async (_what, close, later, poses) => {
    handToTheStage({ close })
    const door = shape('Door')
    await openDiagramOf(door)
    stageView.width = later
    camera.calls.length = 0
    await closeDiagram()
    expect(camera.named('setPose')).toHaveLength(poses)
    expect(camera.named('fit').some(([, what]) => what === 'all')).toBe(poses === 0)
  })
})
