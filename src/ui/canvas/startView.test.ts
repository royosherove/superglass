// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeCamera } from '../../commands/defs/testkit'
import type { FakeCamera } from '../../commands/defs/testkit'
import { createDocument, createNode } from '../../model/defaults'
import { subDiagramsOf } from '../../model/diagrams'
import type { ArchDocument, CameraPose } from '../../model/types'
import { useKeeping } from '../../persistence'
import { loadSample, SAMPLES } from '../../samples'
import { bridge } from '../../scene/bridge'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { honourStartViews } from './startView'

/**
 * When a drawing's start view is honoured, line by line of the order: a view mode in the address, a reload of
 * the same tab, the drawing's start view, nothing kept; that the drawing a page starts on while its workspace
 * diagram is fetched is not that diagram; and that a start view is honoured when a drawing comes onto the stage
 * and never when the drawing on the stage changes in place.
 */

const IN_3D: CameraPose = { position: [900, 700, 900], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
const FLAT: CameraPose = { position: [40, 1000, 60], target: [40, 0, 60], projection: 'orthographic', zoom: 2.5 }
const FROM_BEHIND: CameraPose = { position: [-500, 600, -300], target: [10, 0, 20], projection: 'perspective', zoom: 1 }
/** One frame of the stand-in stage, in milliseconds of the test's clock. */
const FRAME = 16
/** The frames the stage is left to frame a drawing by itself, and the one that shows the start view. */
const framed = () => vi.advanceTimersByTime(4 * FRAME)

/** A drawing with one shape, and with a start view through this camera when one is given. */
function drawing(name: string, pose?: CameraPose): ArchDocument {
  const doc = createDocument(name)
  doc.nodes.n_a = createNode({ id: 'n_a', layerId: doc.layers[0].id })
  if (pose) doc.views = [{ id: 'v_start', name: 'Start view', pose, start: true }]
  return doc
}

let camera: FakeCamera
/** Ends the honouring a test began: the app's own lasts as long as its page. */
let endHonouring: () => void
/** The cameras the stage was sent to. */
const sent = () => camera.calls.filter(([name]) => name === 'setPose').map(([, pose, options]) => ({ pose, ...(options as object) }))
const viewMode = () => useUI.getState().viewMode
/** The start views that the caller was told of, by their ids: each as its camera was sent. */
let told: string[]

/** What the page's address names, and whether this tab's own view of the drawing was put back by a reload. */
interface Start {
  asked?: '2d' | '3d' | null
  workspaceDiagram?: boolean
  reloaded?: boolean
}

/** The app starts on this drawing. */
function startOn(doc: ArchDocument, { asked = null, workspaceDiagram = false, reloaded = false }: Start = {}): void {
  useDoc.getState().setDocument(doc)
  useKeeping.setState({ viewRestored: reloaded })
  endHonouring = honourStartViews({ namesViewMode: asked !== null, namesWorkspaceDiagram: workspaceDiagram }, (view) => told.push(view.id))
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => setTimeout(() => callback(Date.now()), FRAME))
  camera = fakeCamera()
  bridge.camera = camera
  useUI.setState({ viewMode: '2d' })
  endHonouring = () => {}
  told = []
})

afterEach(() => {
  endHonouring()
  bridge.camera = null
  useKeeping.setState({ viewRestored: false })
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('as the app starts', () => {
  it('a view mode in the address wins: a start view of the other mode is left out', () => {
    startOn(drawing('In 3D', IN_3D), { asked: '2d' })
    framed()
    expect(viewMode()).toBe('2d')
    expect(sent()).toEqual([])
  })

  it('a view mode in the address wins whole: a start view of that same mode is left out too, and the stage frames the drawing', () => {
    useUI.setState({ viewMode: '3d' })
    startOn(drawing('In 3D', IN_3D), { asked: '3d' })
    framed()
    expect(viewMode()).toBe('3d')
    expect(sent()).toEqual([])
  })

  it('a reload of the same tab comes back as it was left, not on the start view', () => {
    startOn(drawing('In 3D', IN_3D), { reloaded: true })
    framed()
    expect(viewMode()).toBe('2d')
    expect(sent()).toEqual([])
  })

  it('a drawing with a start view opens in its view mode at once', () => {
    startOn(drawing('In 3D', IN_3D))
    expect(viewMode()).toBe('3d')
  })

  it('takes the start view’s camera once the stage has framed the drawing by itself, without a flight', () => {
    startOn(drawing('In 3D', IN_3D))
    vi.advanceTimersByTime(3 * FRAME)
    expect(sent()).toEqual([])
    vi.advanceTimersByTime(FRAME)
    expect(sent()).toEqual([{ pose: IN_3D, animate: false }])
  })

  it('waits for a stage that is still starting', () => {
    bridge.camera = null
    startOn(drawing('Flat', FLAT))
    vi.advanceTimersByTime(50 * FRAME)
    bridge.camera = camera
    framed()
    expect(sent()).toEqual([{ pose: FLAT, animate: false }])
  })

  it('a start view saved flat opens flat, at its zoom', () => {
    useUI.setState({ viewMode: '3d' })
    startOn(drawing('Flat', FLAT))
    framed()
    expect(viewMode()).toBe('2d')
    expect(sent()).toEqual([{ pose: FLAT, animate: false }])
  })

  it('a drawing without a start view opens exactly as before', () => {
    startOn(drawing('Plain'))
    framed()
    expect(viewMode()).toBe('2d')
    expect(sent()).toEqual([])
  })
})

describe('when another drawing comes onto the stage', () => {
  beforeEach(() => startOn(drawing('Plain')))

  it('it is shown with its start view', () => {
    useDoc.getState().setDocument(drawing('In 3D', IN_3D))
    expect(viewMode()).toBe('3d')
    framed()
    expect(sent()).toEqual([{ pose: IN_3D, animate: false }])
  })

  it('a drawing that takes its place before the stage has framed it is not sent that camera', () => {
    useDoc.getState().setDocument(drawing('In 3D', IN_3D))
    vi.advanceTimersByTime(FRAME)
    useDoc.getState().setDocument(drawing('Another'))
    framed()
    expect(sent()).toEqual([])
  })

  it('a person who picks the other view mode meanwhile keeps it', () => {
    useDoc.getState().setDocument(drawing('In 3D', IN_3D))
    useUI.getState().setViewMode('2d')
    framed()
    expect(viewMode()).toBe('2d')
    expect(sent()).toEqual([])
  })
})

describe('on a page whose address names a workspace diagram, which arrives after the start', () => {
  // What this browser kept opens in 3D, and stands on the stage while the workspace diagram is fetched.
  beforeEach(() => startOn(drawing('Kept in the browser', IN_3D), { workspaceDiagram: true }))

  it('the drawing that stands there meanwhile is left as the app starts, flat', () => {
    framed()
    expect(viewMode()).toBe('2d')
    expect(sent()).toEqual([])
  })

  it('a workspace diagram without a start view opens exactly as before, whatever the browser kept', () => {
    useDoc.getState().setDocument(drawing('Workspace diagram'))
    framed()
    expect(viewMode()).toBe('2d')
    expect(sent()).toEqual([])
  })

  it('a workspace diagram with a start view is shown with its own', () => {
    useDoc.getState().setDocument(drawing('Workspace diagram', FROM_BEHIND))
    framed()
    expect(viewMode()).toBe('3d')
    expect(sent()).toEqual([{ pose: FROM_BEHIND, animate: false }])
  })
})

describe('on a page whose address names a view mode, where the server takes its pictures', () => {
  it.each([
    ['a flat picture of a drawing that opens in 3D', '2d', IN_3D],
    ['a 3D picture of a drawing that opens flat', '3d', FLAT],
    ['a 3D picture of a drawing that opens in 3D', '3d', IN_3D],
  ] as const)('%s: the drawing put on the stage after the start is shown as the address says', (_picture, asked, pose) => {
    useUI.setState({ viewMode: asked })
    startOn(drawing('Plain'), { asked })
    useDoc.getState().setDocument(drawing('Marked', pose))
    framed()
    expect(viewMode()).toBe(asked)
    expect(sent()).toEqual([])
  })
})

describe('while the drawing on the stage changes in place', () => {
  beforeEach(() => {
    startOn(drawing('In 3D', IN_3D))
    framed()
    camera.calls.length = 0
    useUI.getState().setViewMode('2d')
  })

  it('an edit and its undo do not move the camera', () => {
    useDoc.getState().updateNode('n_a', { label: 'Renamed' })
    useDoc.getState().undo()
    framed()
    expect(viewMode()).toBe('2d')
    expect(sent()).toEqual([])
  })

  it('marking another start view does not move the camera', () => {
    useDoc.getState().setStartView(FLAT)
    framed()
    expect(sent()).toEqual([])
  })

  it('a diagram inside a shape opened and closed does not move the camera', () => {
    useDoc.getState().createSubDiagram('n_a')
    useDoc.getState().enterDiagram('n_a')
    useDoc.getState().exitDiagram()
    framed()
    expect(viewMode()).toBe('2d')
    expect(sent()).toEqual([])
  })
})

describe('a start view from which the stage would show nothing of the drawing', () => {
  /** Nine million units from the drawing's one shape, flat; and through the lens with every shape behind the eye. */
  const FAR_FLAT: CameraPose = { position: [9e6, 9e6 + 500, 9e6], target: [9e6, 9e6, 9e6], projection: 'orthographic', zoom: 1 }
  const FAR_IN_3D: CameraPose = { position: [1e7, 1e7, 1e7], target: [-1e7, -1e7, -1e7], projection: 'perspective', zoom: 1 }

  /** The stage is there and has its size. */
  function stageIsThere(): void {
    bridge.store = { getState: () => ({ size: { width: 1280, height: 720 }, invalidate: () => {} }) } as unknown as typeof bridge.store
  }

  afterEach(() => {
    bridge.store = null
  })

  it.each<[string, CameraPose]>([
    ['flat', FAR_FLAT],
    ['in 3D', FAR_IN_3D],
  ])('is passed over when another drawing comes onto a stage that is there (%s): the mode stands, and the camera is sent nowhere', (_how, far) => {
    startOn(drawing('Plain'))
    stageIsThere()
    useDoc.getState().setDocument(drawing('Far', far))
    expect(viewMode()).toBe('2d')
    framed()
    expect(viewMode()).toBe('2d')
    expect(sent()).toEqual([])
  })

  it('as the app starts, before the stage is there, takes the mode at once; once the stage has framed the drawing the camera is sent nowhere, and the stage is back in the mode it had', () => {
    bridge.camera = null
    startOn(drawing('Far', FAR_IN_3D))
    expect(viewMode()).toBe('3d')
    vi.advanceTimersByTime(10 * FRAME)
    bridge.camera = camera
    stageIsThere()
    framed()
    expect(viewMode()).toBe('2d')
    expect(sent()).toEqual([])
  })

  it('is shown where a shape of the drawing would be in sight from it, on a stage that is there as on one that is not', () => {
    startOn(drawing('Plain'))
    stageIsThere()
    useDoc.getState().setDocument(drawing('In 3D', IN_3D))
    expect(viewMode()).toBe('3d')
    framed()
    expect(sent()).toEqual([{ pose: IN_3D, animate: false }])
  })

  describe('while it has taken the mode as the app starts, on a flat stage that is not there yet to judge it', () => {
    beforeEach(() => {
      bridge.camera = null
      startOn(drawing('Far', FAR_IN_3D))
    })

    /** The stage comes, and frames the drawing on it by itself. */
    function theStageComes(): void {
      bridge.camera = camera
      stageIsThere()
      framed()
    }

    it('a person who turns the stage flat and back to 3D meanwhile keeps 3D: nothing is put back over their choice', () => {
      useUI.getState().setViewMode('2d')
      useUI.getState().setViewMode('3d')
      theStageComes()
      expect(viewMode()).toBe('3d')
      expect(sent()).toEqual([])
    })

    it('a person who turns the stage flat meanwhile keeps flat', () => {
      useUI.getState().setViewMode('2d')
      theStageComes()
      expect(viewMode()).toBe('2d')
      expect(sent()).toEqual([])
    })

    it('another drawing that arrives meanwhile, with no start view, stands in the mode the stage had before: it takes no mode of the first', () => {
      useDoc.getState().setDocument(drawing('Second'))
      expect(viewMode()).toBe('2d')
      theStageComes()
      expect(viewMode()).toBe('2d')
    })

    it.each<[string, CameraPose]>([
      ['flat', FAR_FLAT],
      ['in 3D', FAR_IN_3D],
    ])('another drawing that arrives meanwhile with a start view of its own that shows nothing (%s) ends in the mode before the first, too', (_how, far) => {
      useDoc.getState().setDocument(drawing('Second far', far))
      theStageComes()
      expect(viewMode()).toBe('2d')
      expect(sent()).toEqual([])
    })

    it('a start view that is taken off the drawing meanwhile leaves the mode as it stands, on trial no longer: a drawing that arrives later stands in it', () => {
      useDoc.getState().setStartView(null)
      theStageComes()
      useDoc.getState().setDocument(drawing('Second'))
      expect(viewMode()).toBe('3d')
    })

    it('another drawing that arrives after a person has chosen the mode stands in their choice', () => {
      useUI.getState().setViewMode('2d')
      useUI.getState().setViewMode('3d')
      useDoc.getState().setDocument(drawing('Second'))
      theStageComes()
      expect(viewMode()).toBe('3d')
    })
  })
})

describe('what the caller is told', () => {
  /** A camera from which nothing of the drawing would be in sight. */
  const FAR: CameraPose = { position: [1e7, 1e7, 1e7], target: [-1e7, -1e7, -1e7], projection: 'perspective', zoom: 1 }

  afterEach(() => {
    bridge.store = null
  })

  it.each<[string, CameraPose]>([
    ['in 3D', IN_3D],
    ['flat', FLAT],
  ])('a start view %s, once, the moment its camera is sent', (_how, pose) => {
    startOn(drawing('Marked', pose))
    vi.advanceTimersByTime(3 * FRAME)
    expect(told).toEqual([])
    framed()
    expect(told).toEqual(['v_start'])
  })

  it('the start view of a drawing that arrives later', () => {
    startOn(drawing('Plain'))
    useDoc.getState().setDocument(drawing('In 3D', IN_3D))
    framed()
    expect(told).toEqual(['v_start'])
  })

  it.each<[string, () => void]>([
    ['on a page whose address names a view mode', () => startOn(drawing('In 3D', IN_3D), { asked: '3d' })],
    ['after a reload of the same tab', () => startOn(drawing('In 3D', IN_3D), { reloaded: true })],
    ['of a drawing without a start view', () => startOn(drawing('Plain'))],
    [
      'of a start view that is passed over',
      () => {
        startOn(drawing('Plain'))
        bridge.store = { getState: () => ({ size: { width: 1280, height: 720 }, invalidate: () => {} }) } as unknown as typeof bridge.store
        useDoc.getState().setDocument(drawing('Far', FAR))
      },
    ],
    [
      'of a start view that is passed over once the stage is there to judge it',
      () => {
        bridge.camera = null
        startOn(drawing('Far', FAR))
        vi.advanceTimersByTime(10 * FRAME)
        bridge.camera = camera
        bridge.store = { getState: () => ({ size: { width: 1280, height: 720 }, invalidate: () => {} }) } as unknown as typeof bridge.store
      },
    ],
    [
      'of a stage that has no camera',
      () => {
        bridge.camera = null
        startOn(drawing('In 3D', IN_3D))
      },
    ],
  ])('nothing %s', (_where, begin) => {
    begin()
    framed()
    expect(told).toEqual([])
  })

  it('nothing more while the drawing changes in place, a diagram inside a shape opened and closed among it', () => {
    startOn(drawing('In 3D', IN_3D))
    framed()
    useDoc.getState().updateNode('n_a', { label: 'Renamed' })
    useDoc.getState().createSubDiagram('n_a')
    useDoc.getState().enterDiagram('n_a')
    useDoc.getState().exitDiagram()
    framed()
    expect(told).toEqual(['v_start'])
  })
})

describe('the examples', () => {
  it('none carries a start view, so each opens the way the list of examples says', () => {
    const marked = SAMPLES.flatMap((sample) => {
      const doc = loadSample(sample.id)
      if (!doc) return [`${sample.id} did not load`]
      const views = [...doc.views, ...Object.values(subDiagramsOf(doc)).flatMap((diagram) => diagram.views)]
      return views.some((view) => view.start) ? [sample.id] : []
    })
    expect(marked).toEqual([])
  })
})
