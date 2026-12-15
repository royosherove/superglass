import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { onCommandRan, registerCommands, runCommand, unregisterCommands } from '../commands/registry'
import { useRun } from '../factory'
import { createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { toggleSidePanel } from '../ui/sidePanel/away'
import { footButtons } from './cardFoot'
import { doorOf } from './doors'
import { back, chatCoversPlace, check, doIt, end, leave, personActed, putBack, resume, shapeInHand, start } from './engine'
import { readProgress } from './progress'
import { running, startHere, startUnderWay, told } from './running'
import { useTutorial } from './store'
import { LIMITS } from './waiting'

/*
 * The engine with no browser: a tutorial starts only in a practice session and never touches another drawing;
 * a task is done when the app's own state says so, and never before; the last task ends it; leaving keeps the
 * task; and the tutorial ends the moment the tab stops being a practice session.
 */

const session = vi.hoisted(() => ({ practice: false, refuse: false, asked: 0, put: 0, onPut: null as null | (() => void) }))

vi.mock('../persistence/practice', async () => {
  const { useDoc } = await import('../store/docStore')
  return {
    practiceAsked: () => null,
    inPractice: () => session.practice,
    putPractice: (drawing: ArchDocument) => {
      session.asked++
      if (!session.practice || session.refuse) return false
      session.put++
      useDoc.setState({ doc: drawing, past: [], future: [], dirty: false })
      // What a test says happens while the drawing is being put back.
      session.onPut?.()
      return true
    },
  }
})

/** What the page would answer about the stage: there is none here, so each test says it. */
const stage = vi.hoisted(() => ({ whole: true, at: 0 }))

vi.mock('../ui/tutorials/places', async (actual) => ({
  ...(await actual<typeof import('../ui/tutorials/places')>()),
  drawingOnStage: () => stage.whole,
  drawingBox: () => ({ left: stage.at, top: 0, right: stage.at + 400, bottom: 80 }),
}))

/** The tutorial whose lesson's file does not load, by its id: its import rejects, as where the network is down or the build under the page is gone. Null: every lesson loads. */
const lesson = vi.hoisted(() => ({ lost: null as string | null }))

vi.mock('./doors', async (actual) => {
  const real = await actual<typeof import('./doors')>()
  return {
    ...real,
    doorOf: (id: string) => {
      const door = real.doorOf(id)
      return door && door.id === lesson.lost ? { ...door, load: () => Promise.reject(new Error('the file of the lesson did not load')) } : door
    },
  }
})

/** The address this tab had before a tutorial took it (null in a tab of a tutorial's own), and how often the tab was sent back to it. */
const tab = vi.hoisted(() => ({ from: null as string | null, back: 0 }))

vi.mock('./address', async (actual) => ({
  ...(await actual<typeof import('./address')>()),
  goBack: () => {
    if (tab.from === null) return false
    tab.back++
    return true
  },
}))

const kept = new Map<string, string>()
const state = () => useTutorial.getState()
const task = () => state().tutorial?.tasks[state().task]?.id
/** What the app's ordinary voice has up: its messages. */
const voice = () => useUI.getState().toasts.map((toast) => toast.message)
/** Lets what was queued for "after this change" run. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 4; i++) await Promise.resolve()
}
/** Lets frames pass: what waits frame by frame has had its turns. */
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

beforeEach(() => {
  session.practice = true
  session.refuse = false
  session.asked = 0
  session.put = 0
  session.onPut = null
  lesson.lost = null
  tab.from = null
  tab.back = 0
  stage.whole = true
  stage.at = 0
  LIMITS.wait = 0
  LIMITS.quiet = 0
  LIMITS.still = 1_200
  LIMITS.again = 3
  LIMITS.rest = 0
  kept.clear()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  })
  useUI.setState({ zoomPercent: 100, viewMode: '2d', selection: { nodeIds: [], edgeIds: [] }, editing: null, appMode: 'basic', factoryView: 'simulate', waits: false, dialog: 'shortcuts' })
  useRun.setState({ status: 'none', beat: -1 })
})

afterEach(() => {
  end()
  vi.unstubAllGlobals()
})

const pack = () => Object.values(useDoc.getState().doc.nodes).find((node) => node.label === 'Pack')!

/** Does to the stores what a person's keys do in the app, one task of "First steps" at a time. */
const DO: Record<string, () => void> = {
  zoom: () => useUI.setState({ zoomPercent: useUI.getState().zoomPercent + 25 }),
  fit: () => {
    stage.whole = true
    useUI.setState({ zoomPercent: useUI.getState().zoomPercent - 20 })
  },
  select: () => useUI.setState({ selection: { nodeIds: [pack().id], edgeIds: [] } }),
  join: () => {
    const { doc } = useDoc.getState()
    const box = createNode({ layerId: doc.groundLayerId, kind: 'roundedBox', x: 480, z: 0 })
    const way = createEdge({ source: pack().id, target: box.id })
    // The view goes with the new shape: the first shape leaves the stage.
    stage.whole = false
    useDoc.setState({ doc: { ...doc, nodes: { ...doc.nodes, [box.id]: box }, edges: { ...doc.edges, [way.id]: way } }, past: [doc] })
    useUI.setState({ selection: { nodeIds: [box.id], edgeIds: [] }, editing: { type: 'node', id: box.id } })
  },
  name: () => {
    const { doc, past } = useDoc.getState()
    const box = Object.values(doc.nodes).find((node) => node.label === 'Box')!
    useDoc.setState({ doc: { ...doc, nodes: { ...doc.nodes, [box.id]: { ...box, label: 'Ship' } } }, past: [...past, doc] })
    useUI.setState({ editing: null })
  },
  play: () => useRun.setState({ status: 'ready', beat: 1 }),
  threeD: () => useUI.setState({ viewMode: '3d' }),
  flat: () => useUI.setState({ viewMode: '2d' }),
  undo: () => {
    const { past } = useDoc.getState()
    useDoc.setState({ doc: past[past.length - 1], past: past.slice(0, -1), future: [useDoc.getState().doc] })
  },
}

describe('starting', () => {
  it('opens a tutorial on its practice drawing, with the stage set as a browser that remembers nothing would start it', async () => {
    expect(await start('firstSteps')).toBe(true)
    expect(session.put).toBe(1)
    expect(useDoc.getState().doc.name).toBe('Practice: First steps')
    expect(state().phase).toBe('task')
    expect(task()).toBe('zoom')
    expect(running()).toBe(true)
    // The test's browser "remembered" Basic, Simulate, the signs off and an open dialog.
    const ui = useUI.getState()
    expect([ui.appMode, ui.factoryView, ui.viewMode, ui.waits, ui.dialog, ui.tool, ui.sidePanel]).toEqual(['factory', 'build', '2d', true, null, 'select', 'design'])
    expect(ui.lens).toEqual({ build: 'none', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' })
    expect(readProgress().left).toEqual({ firstSteps: 1 })
    expect(readProgress().last).toBe('firstSteps')
  })

  it('changes nothing and answers false where the tab is no practice session: the drawing, its undo and its redo are the same objects', async () => {
    session.practice = false
    const mine = { ...useDoc.getState().doc, name: 'My factory' }
    useDoc.setState({ doc: mine, past: [mine], future: [mine] })
    const before = useDoc.getState()
    const ui = useUI.getState()
    expect(await start('firstSteps')).toBe(false)
    expect(startHere('firstSteps')).toBe(false)
    await settle()
    const after = useDoc.getState()
    expect(after.doc).toBe(before.doc)
    expect(after.past).toBe(before.past)
    expect(after.future).toBe(before.future)
    expect(useUI.getState()).toBe(ui)
    // The engine does not so much as ask for a drawing to be put on the stage: the refusal is its own, first.
    expect(session.asked).toBe(0)
    expect(session.put).toBe(0)
    expect(state().phase).toBe('none')
    expect(running()).toBe(false)
    expect(kept.size).toBe(0)
  })

  it('does nothing more where the practice drawing could not be put on the stage', async () => {
    session.refuse = true
    const ui = useUI.getState()
    expect(await start('firstSteps')).toBe(false)
    expect(state().phase).toBe('none')
    expect(useUI.getState()).toBe(ui)
  })

  it('begins the first task only once the view has stood still for a moment: a framing the app makes by itself just after does not do a task that asks for a zoom', async () => {
    // Started from the end of another tutorial, the interface is still settling under the stage: the app frames
    // the drawing anew a few frames after the engine's own fit.
    LIMITS.wait = 2000
    LIMITS.rest = 60
    const late = setTimeout(() => useUI.setState({ zoomPercent: 200 }), 20)
    try {
      expect(await start('firstSteps')).toBe(true)
      await settle()
      // The task began on the view as the app left it: zooming is still the person's to do.
      expect(useUI.getState().zoomPercent).toBe(200)
      expect(task()).toBe('zoom')
      DO.zoom()
      await settle()
      expect(task()).toBe('select')
    } finally {
      clearTimeout(late)
    }
  })

  it('answers false for a tutorial there is none of', async () => {
    expect(await start('nosuch')).toBe(false)
    expect(state().phase).toBe('none')
  })

  describe('with something the person took into their hands while the lesson was on its way', () => {
    /** The lesson's file has come, and what was queued for that moment has had frames to run in. */
    const lessonCame = async (id: string): Promise<void> => {
      await doorOf(id)?.load?.().catch(() => undefined)
      await pause(30)
    }
    const NOTHING = { dialog: null, editing: null, renamingLayerId: null, renamingDocument: false, renamingDiagram: false } as const

    // Nothing is in the person's hands as the lesson is asked for, and nothing is left in them for the next test.
    beforeEach(() => useUI.setState(NOTHING))
    afterEach(() => useUI.setState(NOTHING))

    it.each([
      ['the list of commands', { dialog: 'palette' }],
      ['a name that is being typed on a shape', { editing: { type: 'node', id: 'n1' } }],
      ['a rename of a layer', { renamingLayerId: 'l1' }],
      ['a rename of the document', { renamingDocument: true }],
      ['a rename of the diagram', { renamingDiagram: true }],
    ] as const)('sets no stage under %s: the lesson starts once the person has let go of it', async (_what, taken) => {
      const started = start('firstSteps')
      useUI.setState(taken)
      await lessonCame('firstSteps')
      expect([useUI.getState(), state().phase, session.put]).toEqual([expect.objectContaining(taken), 'none', 0])
      useUI.setState(NOTHING)
      expect(await started).toBe(true)
      expect([state().phase, task(), session.put]).toEqual(['task', 'zoom', 1])
    })

    it.each([
      ['the list of commands or a dialog: it starts when they close it', { dialog: 'palette' }, 'The tutorial “First steps” starts when you close this.'],
      ['a name that is being typed: it starts when they finish it', { renamingDiagram: true }, 'The tutorial “First steps” starts when you finish typing this name.'],
    ] as const)('says so in the app\'s ordinary voice while it waits for %s, once; the sentence goes as the tutorial starts', async (_what, taken, sentence) => {
      const started = start('firstSteps')
      useUI.setState(taken)
      await lessonCame('firstSteps')
      expect(voice()).toEqual([sentence])
      useUI.setState(NOTHING)
      expect(await started).toBe(true)
      expect(voice()).toEqual([])
    })

    it('keeps the sentence up for as long as it waits: a message of the app\'s goes by itself after a few seconds, and they may stay a minute', async () => {
      const started = start('firstSteps')
      useUI.getState().openDialog('palette')
      await lessonCame('firstSteps')
      await pause(3_400)
      expect(voice()).toEqual(['The tutorial “First steps” starts when you close this.'])
      useUI.getState().openDialog(null)
      expect(await started).toBe(true)
    })

    it('says the other sentence where they go from the one thing to the other: the row of the list that begins a name', async () => {
      LIMITS.quiet = 80
      const started = start('firstSteps')
      useUI.getState().openDialog('palette')
      await lessonCame('firstSteps')
      useUI.setState({ dialog: null, renamingDiagram: true })
      await pause(150)
      expect(voice()).toEqual(['The tutorial “First steps” starts when you finish typing this name.'])
      useUI.setState(NOTHING)
      expect(await started).toBe(true)
    })

    it('promises nothing of a lesson that did not load: the sentence that it could not be opened comes once they have let go', async () => {
      lesson.lost = 'firstSteps'
      const started = start('firstSteps')
      useUI.getState().openDialog('palette')
      await pause(30)
      expect(voice()).toEqual([])
      useUI.getState().openDialog(null)
      expect(await started).toBe(false)
      expect(voice()).toEqual(['The tutorial “First steps” could not be opened. Choose it from the list to try again.'])
    })

    it('waits for the dialog that a row of the list of commands opens next: the list closes a moment before its command runs', async () => {
      LIMITS.quiet = 80
      const started = start('firstSteps')
      useUI.getState().openDialog('palette')
      await lessonCame('firstSteps')
      // The row "Settings…": the list closes, and the dialog it asks for opens a few frames later.
      useUI.getState().openDialog(null)
      await pause(20)
      useUI.getState().openDialog('settings')
      await pause(150)
      expect([useUI.getState().dialog, state().phase]).toEqual(['settings', 'none'])
      useUI.getState().openDialog(null)
      expect(await started).toBe(true)
    })

    it('takes what was opened before the engine was asked for the person\'s own, in a page that is starting the tutorial its address names: the page said so before a key could come', async () => {
      let ask = (): void => {}
      const started = new Promise<void>((go) => (ask = go)).then(() => start('firstSteps'))
      startUnderWay(started)
      useUI.getState().openDialog('palette')
      ask()
      await lessonCame('firstSteps')
      expect([useUI.getState().dialog, state().phase]).toEqual(['palette', 'none'])
      useUI.getState().openDialog(null)
      expect(await started).toBe(true)
    })
  })

  describe('where the lesson\'s file does not load', () => {
    const SENTENCE = 'The tutorial “Layers and 3D” could not be opened. Choose it from the list to try again.'
    const said = () => useUI.getState().toasts.map((toast) => [toast.message, toast.tone])

    beforeEach(() => {
      lesson.lost = 'layers'
      useUI.setState({ toasts: [] })
    })

    afterEach(async () => {
      // Nothing of a test that is over waits for the list to close.
      tab.from = null
      useUI.getState().openDialog(null)
      await settle()
    })

    it('answers false', async () => {
      expect(await start('layers')).toBe(false)
    })

    it('says so in one sentence, as the tutorials say that there is no tutorial of a name: a message that goes by itself', async () => {
      await start('layers')
      expect(said()).toEqual([[SENTENCE, 'info']])
    })

    it('opens the list of tutorials, to choose it again', async () => {
      await start('layers')
      expect(useUI.getState().dialog).toBe('tutorials')
    })

    it('does not put the list of tutorials in the place of a dialog the person opened meanwhile: the sentence and the list come once it is closed', async () => {
      useUI.setState({ dialog: null })
      const started = start('layers')
      useUI.getState().openDialog('palette')
      await pause(30)
      expect([said(), useUI.getState().dialog]).toEqual([[], 'palette'])
      useUI.getState().openDialog(null)
      expect(await started).toBe(false)
      expect([said(), useUI.getState().dialog]).toEqual([[[SENTENCE, 'info']], 'tutorials'])
    })

    it('puts nothing on the stage: no practice drawing is asked for, and the drawing there is the same object', async () => {
      const drawing = useDoc.getState().doc
      await start('layers')
      expect([session.asked, session.put, useDoc.getState().doc === drawing]).toEqual([0, 0, true])
    })

    it('brings no tutorial into hand', async () => {
      await start('layers')
      expect([state().phase, running()]).toEqual(['none', false])
    })

    it('notes nothing of the tutorial: in the list it is neither begun nor the one left last', async () => {
      await start('layers')
      expect(kept.size).toBe(0)
    })

    it('says nothing once another tutorial was asked for meanwhile: that one opens, with no list over it', async () => {
      const lost = start('layers')
      const opened = start('firstSteps')
      expect([await lost, await opened]).toEqual([false, true])
      expect([said(), useUI.getState().dialog, task()]).toEqual([[], null, 'zoom'])
    })

    it('lets go of that sentence when the lesson loads after all, chosen again: it would say what is no longer so', async () => {
      await start('layers')
      lesson.lost = null
      expect([await start('layers'), said()]).toEqual([true, []])
    })

    it('leaves a practice drawing that is being put back to come to its task: the opening under way is not stopped', async () => {
      await start('firstSteps')
      putBack()
      const meanwhile = state().phase
      await start('layers')
      await vi.waitFor(() => expect([meanwhile, state().phase, task()]).toEqual(['opening', 'task', 'zoom']))
    })

    it('keeps the list shut while a practice drawing is being put back, as every door to the list does: the sentence alone is said', async () => {
      await start('firstSteps')
      putBack()
      await start('layers')
      expect([said(), useUI.getState().dialog]).toEqual([[[SENTENCE, 'info']], null])
    })

    describe('in a tab that the tutorial took from an example, where no card is there to leave by', () => {
      beforeEach(() => {
        tab.from = 'http://localhost/?sample=tiny'
      })

      it('goes back to the address the tab had once the list is closed with nothing chosen', async () => {
        await start('layers')
        useUI.getState().openDialog(null)
        await settle()
        expect(tab.back).toBe(1)
      })

      it('stays for as long as the list is open', async () => {
        await start('layers')
        await settle()
        expect(tab.back).toBe(0)
      })

      it('stays where a row was chosen: the press that closes the list asks for that tutorial, and it opens here', async () => {
        await start('layers')
        useUI.getState().openDialog(null)
        expect([await start('firstSteps'), tab.back]).toEqual([true, 0])
      })

      it('stays where the tab is no practice session any more: what is on its stage is a person\'s', async () => {
        await start('layers')
        session.practice = false
        useUI.getState().openDialog(null)
        await settle()
        expect(tab.back).toBe(0)
      })
    })
  })
})

describe('a task', () => {
  it('is done when the app says so, never before, and the next begins at once: all nine of "First steps"', async () => {
    await start('firstSteps')
    // A tutorial counts its own tasks from the moment it opens (the card says each once).
    const from = { begun: state().begun, finished: state().finished }
    expect(from).toEqual({ begun: 1, finished: 0 })
    const order = ['zoom', 'select', 'join', 'name', 'fit', 'play', 'threeD', 'flat', 'undo']
    for (const [i, id] of order.entries()) {
      expect(task(), `task ${i + 1}`).toBe(id)
      expect(state().phase).toBe('task')
      // Something else instead: nothing is done by it.
      useUI.setState({ hoveredNodeId: `n_${i}` })
      await settle()
      expect(task(), `${id} is not done by something else`).toBe(id)
      DO[id]()
      await settle()
      if (i + 1 < order.length) expect(readProgress().left).toEqual({ firstSteps: i + 2 })
    }
    expect(state().phase).toBe('ended')
    expect(state().finished - from.finished).toBe(9)
    expect(state().begun - from.begun).toBe(8)
    expect(readProgress()).toMatchObject({ done: ['firstSteps'], left: {}, last: 'firstSteps' })
    expect(running()).toBe(true)
  })

  it('keeps what the task just done says to look at, as the next begins', async () => {
    await start('firstSteps')
    expect(state().before).toBeNull()
    DO.zoom()
    await settle()
    expect(task()).toBe('select')
    expect(state().before).toBe('This is a practice drawing: nothing here is kept.')
    // A task that says nothing to look at leaves no line of its own behind.
    DO.select()
    await settle()
    expect(task()).toBe('join')
    expect(state().before).toBeNull()
  })

  it('says why the command it names cannot run now, in the command\'s own words, and stops saying it when it can', async () => {
    let can = false
    registerCommands([{ id: 'insert.connected.east', title: 'Add connected shape to the right', group: 'Insert', run: () => {}, enabled: () => can }])
    const { splitDefs } = await import('../commands/meta')
    splitDefs([{ id: 'insert.connected.east', title: 'Add connected shape to the right', group: 'Insert', run: () => {}, meta: { unavailable: 'Select one shape first' } }])
    await start('firstSteps')
    for (const id of ['zoom', 'select']) {
      DO[id]()
      await settle()
    }
    expect(task()).toBe('join')
    expect(state().note).toBe('Select one shape first')
    can = true
    useUI.setState({ hoveredNodeId: 'again' })
    await settle()
    expect(state().note).toBeNull()
    unregisterCommands(['insert.connected.east'])
  })

  it('holds several checks one after another since the task began', async () => {
    const { check } = await import('./engine')
    await start('firstSteps')
    const tutorial = state().tutorial!
    const first = { ...tutorial.tasks[0], done: [(now: { ui: { exporting: boolean } }) => now.ui.exporting, (now: { ui: { exporting: boolean } }) => !now.ui.exporting] }
    useTutorial.setState({ tutorial: { ...tutorial, tasks: [first as never, ...tutorial.tasks.slice(1)] } })
    check()
    expect([task(), state().got]).toEqual(['zoom', 0])
    useUI.setState({ exporting: true })
    await settle()
    expect([task(), state().got]).toEqual(['zoom', 1])
    useUI.setState({ exporting: false })
    await settle()
    expect(task()).toBe('select')
    expect(state().got).toBe(0)
  })
})

describe('leaving', () => {
  it('keeps the task, stops asking, and goes on from the same task in the page that was left', async () => {
    await start('firstSteps')
    DO.zoom()
    await settle()
    leave()
    expect(state().phase).toBe('left')
    expect(task()).toBe('select')
    expect(readProgress().left).toEqual({ firstSteps: 2 })
    DO.select()
    await settle()
    expect(task(), 'nothing is seen done while the tutorial is left').toBe('select')
    resume()
    await settle()
    expect(state().phase).toBe('task')
    expect(task()).toBe('join')
  })
})

describe('opening at a task, and the card\'s controls', () => {
  /** The commands the tasks of "First steps" run, doing to the stores what they do in the app. */
  const COMMANDS: Array<[string, string]> = [
    ['view.zoomIn', 'zoom'],
    ['insert.connected.east', 'join'],
    ['view.fit', 'fit'],
    ['run.toggle', 'play'],
    ['view.3d', 'threeD'],
    ['view.2d', 'flat'],
    ['edit.undo', 'undo'],
  ]
  const shapes = () => Object.values(useDoc.getState().doc.nodes).map((node) => node.label)

  beforeEach(() => {
    registerCommands(COMMANDS.map(([id, what]) => ({ id, title: id, group: 'Help', run: () => DO[what]() })))
  })
  afterEach(() => unregisterCommands(COMMANDS.map(([id]) => id)))

  it('carries the tasks before it out by their keys: the drawing is as that task begins, and only that task is said', async () => {
    expect(await start('firstSteps', 4)).toBe(true)
    expect([state().phase, task()]).toEqual(['task', 'name'])
    expect(shapes()).toEqual(['Order', 'Pack', 'Box'])
    expect(useUI.getState().editing).not.toBeNull()
    expect(useUI.getState().zoomPercent).toBeGreaterThan(100)
    expect(readProgress().left).toEqual({ firstSteps: 4 })
    expect([state().begun, state().finished]).toEqual([1, 0])
  })

  it('opens at the task it was left at; a task asked for has the last word', async () => {
    kept.set('superglass.tutorials', JSON.stringify({ v: 1, offered: false, done: [], left: { firstSteps: 3 }, last: 'firstSteps' }))
    expect(await start('firstSteps')).toBe(true)
    expect(task()).toBe('join')
    expect(shapes()).toEqual(['Order', 'Pack'])
    expect(useUI.getState().selection.nodeIds).toEqual([pack().id])
    end()
    expect(await start('firstSteps', 2)).toBe(true)
    expect(task()).toBe('select')
    expect(useUI.getState().selection.nodeIds).toEqual([])
    end()
    // A finished tutorial was left at no task: it opens at its first.
    kept.set('superglass.tutorials', JSON.stringify({ v: 1, offered: false, done: ['firstSteps'], left: {}, last: 'firstSteps' }))
    expect(await start('firstSteps')).toBe(true)
    expect(task()).toBe('zoom')
  })

  it('stands at the task whose keys could not be carried out, and at the last task for a number past the end', async () => {
    // No field has the keyboard here, so the name cannot be typed: the tutorial stands at that task.
    expect(await start('firstSteps', 99)).toBe(true)
    expect(task()).toBe('name')
    expect(readProgress().left).toEqual({ firstSteps: 4 })
  })

  it('"Back" opens the task before on a drawing as that task begins; there is none before the first', async () => {
    await start('firstSteps', 3)
    const drawing = useDoc.getState().doc.id
    back()
    await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'select']))
    expect(useDoc.getState().doc.id).not.toBe(drawing)
    expect(useUI.getState().selection.nodeIds).toEqual([])
    back()
    await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'zoom']))
    const first = useDoc.getState().doc
    back()
    await settle()
    expect(useDoc.getState().doc).toBe(first)
    expect(task()).toBe('zoom')
  })

  it('"Do it for me" puts the drawing back as the task begins, carries its keys out and goes on: the same end from any state', async () => {
    await start('firstSteps', 3)
    // Begun otherwise: Pack was taken away and another shape is marked.
    const { doc } = useDoc.getState()
    const order = Object.values(doc.nodes).find((node) => node.label === 'Order')!
    useDoc.setState({ doc: { ...doc, nodes: { [order.id]: order }, edges: {} } })
    useUI.setState({ selection: { nodeIds: [order.id], edgeIds: [] } })
    await settle()
    expect(task()).toBe('join')
    expect(await doIt()).toBe(true)
    await vi.waitFor(() => expect(task()).toBe('name'))
    expect(shapes()).toEqual(['Order', 'Pack', 'Box'])
    expect(state().doing).toBe(false)
    expect(readProgress().left).toEqual({ firstSteps: 4 })
  })

  it('tells the chat whether the person did the task before the one in hand themselves: not at the first task, not after "Do it for me", not after "Back"', async () => {
    await start('firstSteps')
    expect(told()?.task).toMatchObject({ number: 1, byPerson: false })
    DO.zoom()
    await settle()
    expect(told()?.task).toMatchObject({ number: 2, byPerson: true })
    expect(await doIt()).toBe(true)
    await vi.waitFor(() => expect(task()).toBe('join'))
    expect(told()?.task).toMatchObject({ number: 3, byPerson: false })
    back()
    await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'select']))
    expect(told()?.task).toMatchObject({ number: 2, byPerson: false })
    DO.select()
    await settle()
    expect(told()?.task).toMatchObject({ number: 3, byPerson: true })
  })

  it('tells the chat that the card did a task the app sees done only a moment after its keys (the view was still on its way as "Do it for me" ended): the task that comes is not the person\'s doing', async () => {
    // The zoom's command runs and the view is still on its way: the app sees no zoom yet.
    unregisterCommands(['view.zoomIn'])
    registerCommands([{ id: 'view.zoomIn', title: 'view.zoomIn', group: 'Help', run: () => undefined }])
    await start('firstSteps')
    expect(await doIt()).toBe(true)
    await settle()
    expect([task(), state().doing]).toEqual(['zoom', false])
    // The view arrives: only now does the app see the task done.
    DO.zoom()
    await settle()
    expect(told()?.task).toMatchObject({ number: 2, byPerson: false })
    // The task after it, done by the person's own hand, is theirs to say.
    DO.select()
    await settle()
    expect(told()?.task).toMatchObject({ number: 3, byPerson: true })
  })

  it('leaves a task to the person where the card could not carry its keys out: done by their own hand after that, it is theirs to say', async () => {
    await start('firstSteps', 4)
    // No field has the keyboard here, so the card cannot type the name.
    expect(await doIt()).toBe(false)
    expect([task(), state().doing]).toEqual(['name', false])
    DO.name()
    await settle()
    expect(told()?.task).toMatchObject({ number: 5, byPerson: true })
  })

  it('"Do it for me" and "Back" are the buttons of the task the press was made at, also where the press itself did that task: the same end as from any state, and the next task is not done unasked', async () => {
    await start('firstSteps', 2)
    // Pressed at task 2; the press itself did it (a press closes a name that is being typed, and the name is
    // kept): by the time the press arrives task 3 is in hand.
    DO.select()
    await settle()
    expect(task()).toBe('join')
    const drawing = useDoc.getState().doc
    expect(await doIt(1)).toBe(true)
    await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'join']))
    // Task 2 was put back as it begins and done by its keys: a drawing built anew, Pack marked, nothing joined.
    expect(useDoc.getState().doc.id).not.toBe(drawing.id)
    expect(shapes()).toEqual(['Order', 'Pack'])
    expect(useUI.getState().selection.nodeIds).toEqual([pack().id])
    // Asked for at the task in hand, it does that one.
    expect(await doIt(2)).toBe(true)
    await vi.waitFor(() => expect(task()).toBe('name'))
    // "Back" pressed at task 3, which the press did: the task before THAT one.
    back(2)
    await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'select']))
    expect(shapes()).toEqual(['Order', 'Pack'])
  })

  it('says a task once: not again when the same task begins again for "Do it for me" or "Put it back"; and the card\'s head keeps the task while the drawing is put back', async () => {
    await start('firstSteps', 3)
    const said = state().begun
    expect([state().task, state().said]).toEqual([2, 2])
    const doing = doIt()
    // Meanwhile the head says the task in hand, not the first, and its sentence stays as it was said.
    expect([state().phase, state().task, state().said, state().begun]).toEqual(['opening', 2, 2, said])
    expect(await doing).toBe(true)
    await vi.waitFor(() => expect(task()).toBe('name'))
    // The task done for the person was not said again; the next was, once.
    expect(state().begun).toBe(said + 1)
    putBack()
    expect([state().phase, state().task, state().said]).toEqual(['opening', 3, 3])
    await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'name']))
    expect(state().begun).toBe(said + 1)
    // "Back" begins another task: nothing is said meanwhile, and that task is said as it begins.
    back()
    expect([state().phase, state().task, state().said]).toEqual(['opening', 2, null])
    await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'join']))
    expect([state().said, state().begun]).toEqual([2, said + 2])
  })

  it('shows, after a rebuild, the tab of the side panel that was forward when the task first began', async () => {
    await start('firstSteps', 2)
    // A view brings its own tab forward the first time it opens in a page: here it is forward as task 3 first begins.
    useUI.setState({ sidePanel: 'view' })
    DO.select()
    await settle()
    expect(task()).toBe('join')
    putBack()
    await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'join']))
    expect(useUI.getState().sidePanel).toBe('view')
    // The task before it first began with Design forward.
    back()
    await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'select']))
    expect(useUI.getState().sidePanel).toBe('design')
    // Only after a rebuild: a task that begins again by the person's own hand leaves the panel as the person has it.
    useUI.setState({ sidePanel: 'agent' })
    DO.select()
    await settle()
    expect(task()).toBe('join')
    expect(useUI.getState().sidePanel).toBe('agent')
  })

  it('never takes the chat from a person who is reading in it: in front as the drawing begins to be put back, it is in front again, and it is never remembered as a task\'s tab', async () => {
    await start('firstSteps', 2)
    // The chat is in front as task 3 first begins.
    useUI.setState({ sidePanel: 'agent' })
    DO.select()
    await settle()
    expect(task()).toBe('join')
    putBack()
    await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'join']))
    expect(useUI.getState().sidePanel).toBe('agent')
    // It was not remembered: once the person has put it away, the task begins again with the panel as a page starts it.
    useUI.setState({ sidePanel: 'design' })
    putBack()
    await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'join']))
    expect(useUI.getState().sidePanel).toBe('design')
    // And a task that first began under another tab leaves the chat in front all the same.
    useUI.setState({ sidePanel: 'agent' })
    back()
    await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'select']))
    expect(useUI.getState().sidePanel).toBe('agent')
  })

  it('puts the chat away for a task whose place is the side panel, and the card says how it comes back for as long as it is away', async () => {
    await start('layers')
    expect(task()).toBe('select')
    useUI.setState({ sidePanel: 'agent' })
    expect(state().note).toBeNull()
    // The first task done by hand: the second points at the side panel, where the list of layers is.
    const database = Object.values(useDoc.getState().doc.nodes).find((node) => node.label === 'Database')!
    useUI.setState({ selection: { nodeIds: [database.id], edgeIds: [] } })
    await settle()
    expect(task()).toBe('add')
    expect(useUI.getState().sidePanel).toBe('design')
    expect(state().note).toBe('The chat was put away for this task: {agent.chat} brings it back.')
    // The chat's key brings it back: the card then names the tab that shows the task's place, by its button and
    // not by the chat's key; and says the first again where the chat is put away once more.
    useUI.setState({ sidePanel: 'agent' })
    await settle()
    expect(state().note).toBe('This task is in the Design tab: press “Design”, above the chat.')
    useUI.setState({ sidePanel: 'design' })
    await settle()
    expect(state().note).toBe('The chat was put away for this task: {agent.chat} brings it back.')
    // "Put it back" with the chat in front: the task's own tab again, and the line again.
    useUI.setState({ sidePanel: 'agent' })
    putBack()
    await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'add']))
    expect([useUI.getState().sidePanel, state().note]).toEqual(['design', 'The chat was put away for this task: {agent.chat} brings it back.'])
  })

  describe('once the task the chat was put away for is over', () => {
    /** "Add layer above" as the app does it: a new layer above, and it is the active one. */
    const addLayer = (): void => useUI.setState({ activeLayerId: useDoc.getState().addLayer({ where: 'above' }) })
    /** "Layers and 3D" at its second task, whose place is the side panel, reached with the chat in front: the chat is put away. */
    const chatIsPutAway = async (): Promise<void> => {
      await start('layers')
      useUI.setState({ sidePanel: 'agent' })
      const database = Object.values(useDoc.getState().doc.nodes).find((node) => node.label === 'Database')!
      useUI.setState({ selection: { nodeIds: [database.id], edgeIds: [] } })
      await settle()
      expect([task(), useUI.getState().sidePanel]).toEqual(['add', 'design'])
    }

    beforeEach(() => registerCommands([{ id: 'layer.addAbove', title: 'layer.addAbove', group: 'Help', run: addLayer }]))
    afterEach(() => unregisterCommands(['layer.addAbove']))

    it('brings the chat back in front as a task begins whose place is not the side panel', async () => {
      await chatIsPutAway()
      addLayer()
      await settle()
      expect([task(), useUI.getState().sidePanel, state().note]).toEqual(['lift', 'agent', null])
    })

    it('does so after "Do it for me" at that task, pressed with the chat brought back over its place', async () => {
      await chatIsPutAway()
      useUI.setState({ sidePanel: 'agent' })
      expect(await doIt()).toBe(true)
      await vi.waitFor(() => expect(task()).toBe('lift'))
      expect(useUI.getState().sidePanel).toBe('agent')
    })

    it('does so after "Back" from that task: the task before has the chat in front again', async () => {
      await chatIsPutAway()
      back()
      await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'select']))
      expect(useUI.getState().sidePanel).toBe('agent')
    })

    it('leaves a tab the person chose while the chat was away: the chat is theirs to bring back', async () => {
      await chatIsPutAway()
      useUI.setState({ sidePanel: 'view' })
      addLayer()
      await settle()
      expect([task(), useUI.getState().sidePanel]).toEqual(['lift', 'view'])
    })
  })

  it('brings back, as it was, a side panel the person hid, as a task begins whose place it is', async () => {
    await start('layers')
    useUI.setState({ panels: { layers: true, inspector: false } })
    toggleSidePanel()
    expect(useUI.getState().panels).toEqual({ layers: false, inspector: false })
    const database = Object.values(useDoc.getState().doc.nodes).find((node) => node.label === 'Database')!
    useUI.setState({ selection: { nodeIds: [database.id], edgeIds: [] } })
    await settle()
    expect([task(), useUI.getState().sidePanel, useUI.getState().panels]).toEqual(['add', 'design', { layers: true, inspector: false }])
  })

  it('opens the list of layers for a task whose place is among the layers, where the Design tab shows none of its parts and no person hid it: a narrow window', async () => {
    await start('layers')
    useUI.setState({ panels: { layers: false, inspector: false } })
    const database = Object.values(useDoc.getState().doc.nodes).find((node) => node.label === 'Database')!
    useUI.setState({ selection: { nodeIds: [database.id], edgeIds: [] } })
    await settle()
    expect([task(), useUI.getState().sidePanel, useUI.getState().panels]).toEqual(['add', 'design', { layers: true, inspector: false }])
    // And closes it again as the next task begins, whose place is a menu: the list is not left over the stage.
    useUI.setState({ activeLayerId: useDoc.getState().addLayer({ where: 'above' }) })
    await settle()
    expect([task(), useUI.getState().panels]).toEqual(['lift', { layers: false, inspector: false }])
  })

  it('leaves the list of layers as a person had it: open before the task, it is open after it', async () => {
    await start('layers')
    const database = Object.values(useDoc.getState().doc.nodes).find((node) => node.label === 'Database')!
    useUI.setState({ selection: { nodeIds: [database.id], edgeIds: [] } })
    await settle()
    useUI.setState({ activeLayerId: useDoc.getState().addLayer({ where: 'above' }) })
    await settle()
    expect([task(), useUI.getState().panels.layers]).toEqual(['lift', true])
  })

  it('says nothing of the chat for a task in the side panel that begins with another tab in front', async () => {
    await start('layers')
    const database = Object.values(useDoc.getState().doc.nodes).find((node) => node.label === 'Database')!
    useUI.setState({ selection: { nodeIds: [database.id], edgeIds: [] } })
    await settle()
    expect([task(), useUI.getState().sidePanel, state().note]).toEqual(['add', 'design', null])
  })

  it('knows that the chat stands where a task points, however the chat came there, and only for a task whose place is the side panel', async () => {
    await start('layers')
    const first = useTutorial.getState().tutorial!.tasks[0]
    // The first task points at a shape: the chat in front covers nothing of it.
    useUI.setState({ sidePanel: 'agent' })
    await settle()
    expect([chatCoversPlace(first), state().note]).toEqual([false, null])
    useUI.setState({ sidePanel: 'design' })
    const database = Object.values(useDoc.getState().doc.nodes).find((node) => node.label === 'Database')!
    useUI.setState({ selection: { nodeIds: [database.id], edgeIds: [] } })
    await settle()
    const inSidePanel = useTutorial.getState().tutorial!.tasks[1]
    expect([task(), chatCoversPlace(inSidePanel), state().note]).toEqual(['add', false, null])
    // The person asks the agent at this task: the chat was never put away for it, and it covers the place now.
    useUI.setState({ sidePanel: 'agent' })
    await settle()
    expect([chatCoversPlace(inSidePanel), state().note]).toEqual([true, 'This task is in the Design tab: press “Design”, above the chat.'])
    useUI.setState({ sidePanel: 'design' })
    await settle()
    expect([chatCoversPlace(inSidePanel), state().note]).toEqual([false, null])
  })

  it('opens again, after a rebuild, a dock that stood open when the task first began: a dock a view opened by itself', async () => {
    await start('firstSteps', 2)
    const closed = useUI.getState().dock
    expect(closed.build.open).toBe(false)
    // A view opens its dock by itself the first time something happens in a page: here it is open as task 3 first begins.
    const open = { ...closed, build: { ...closed.build, open: true, height: 300 } }
    useUI.setState({ dock: open })
    DO.select()
    await settle()
    expect(task()).toBe('join')
    // "Put it back" sets every dock as a page starts it; the task then begins with the docks as it first began.
    putBack()
    await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'join']))
    expect(useUI.getState().dock.build).toEqual({ ...closed.build, open: true, height: 300 })
    // The task before it first began with every dock as a page starts it.
    back()
    await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'select']))
    expect(useUI.getState().dock.build.open).toBe(false)
    // Only after a rebuild: a task that begins by the person's own hand leaves the docks as the person has them.
    useUI.setState({ dock: { ...useUI.getState().dock, story: { ...useUI.getState().dock.story, open: true } } })
    DO.select()
    await settle()
    expect(task()).toBe('join')
    expect([useUI.getState().dock.story.open, useUI.getState().dock.build.open]).toEqual([true, false])
  })

  it('holds the shape a task points at from the moment the task begins: a name half typed, kept in the drawing while its editor is open, is not a shape gone', async () => {
    await start('firstSteps', 4)
    const naming = state().tutorial!.tasks[3]
    const box = Object.values(useDoc.getState().doc.nodes).find((node) => node.label === 'Box')!
    expect(shapeInHand(naming)?.id).toBe(box.id)
    // What the editor does when the typing pauses: the text so far is in the drawing, and the name stays open.
    const rename = (label: string): void => {
      const { doc } = useDoc.getState()
      useDoc.setState({ doc: { ...doc, nodes: { ...doc.nodes, [box.id]: { ...box, label } } } })
    }
    rename('Sh')
    await settle()
    expect([task(), state().amiss, state().note]).toEqual(['name', null, null])
    expect(shapeInHand(naming)?.id).toBe(box.id)
    rename('Ship')
    await settle()
    expect([task(), state().amiss]).toEqual(['name', null])
    // Taken away, it is gone, and the card says so.
    const { doc } = useDoc.getState()
    const nodes = { ...doc.nodes }
    delete nodes[box.id]
    useDoc.setState({ doc: { ...doc, nodes, edges: {} } })
    await settle()
    expect([task(), state().amiss]).toEqual(['name', 'The shape this task needs is gone.'])
    expect(shapeInHand(naming)).toBeNull()
  })

  it('takes a shape that was given another name for gone once its name is closed, not while it is open, where naming it is not the task', async () => {
    await start('firstSteps', 2)
    const marked = pack()
    const { doc } = useDoc.getState()
    useUI.setState({ editing: { type: 'node', id: marked.id } })
    useDoc.setState({ doc: { ...doc, nodes: { ...doc.nodes, [marked.id]: { ...marked, label: 'Pa' } } } })
    await settle()
    expect([task(), state().amiss]).toEqual(['select', null])
    useUI.setState({ editing: null })
    await settle()
    expect([task(), state().amiss]).toEqual(['select', 'The shape this task needs is gone.'])
  })

  it('holds, of two shapes of one name, the one whose name is open: a stray shape does not take the ring, and the join is seen done all the same', async () => {
    await start('firstSteps', 3)
    // Something else first: a shape joined to Order, named "Box" as every new shape is.
    const { doc } = useDoc.getState()
    const order = Object.values(doc.nodes).find((node) => node.label === 'Order')!
    const stray = createNode({ layerId: doc.groundLayerId, kind: 'roundedBox', x: 0, z: 240 })
    const way = createEdge({ source: order.id, target: stray.id })
    useDoc.setState({ doc: { ...doc, nodes: { ...doc.nodes, [stray.id]: stray }, edges: { ...doc.edges, [way.id]: way } }, past: [doc] })
    await settle()
    expect(task()).toBe('join')
    // Then as the card says.
    DO.join()
    await settle()
    expect(task()).toBe('name')
    expect(shapes()).toEqual(['Order', 'Pack', 'Box', 'Box'])
    const open = useUI.getState().editing
    expect(shapeInHand(state().tutorial!.tasks[3])?.id).toBe(open?.id)
    expect(open?.id).not.toBe(stray.id)
  })

  it('says its one sentence where the task cannot be done as the app stands, and "Put it back" gives the task its drawing', async () => {
    await start('firstSteps', 2)
    expect(state().amiss).toBeNull()
    const { doc } = useDoc.getState()
    const nodes = { ...doc.nodes }
    delete nodes[pack().id]
    useDoc.setState({ doc: { ...doc, nodes, edges: {} } })
    await settle()
    expect([task(), state().amiss]).toEqual(['select', 'The shape this task needs is gone.'])
    putBack()
    await vi.waitFor(() => expect([state().phase, task(), state().amiss]).toEqual(['task', 'select', null]))
    expect(shapes()).toEqual(['Order', 'Pack'])
    // Another interface than the tutorial's.
    useUI.setState({ appMode: 'basic' })
    await settle()
    expect(state().amiss).toBe('This task is done in the AI factory interface.')
    useUI.setState({ appMode: 'factory' })
    await settle()
    expect(state().amiss).toBeNull()
  })

  it('holds a shape a task points at by its kind whatever is written on it: with another name on it, it is not a shape gone', async () => {
    await start('factoryByKeys')
    const first = state().tutorial!.tasks[0]
    const { doc } = useDoc.getState()
    const customer = Object.values(doc.nodes)[0]
    expect([first.point, shapeInHand(first)?.id]).toEqual([{ shape: 'Customer', kind: 'person' }, customer.id])
    useDoc.setState({ doc: { ...doc, nodes: { [customer.id]: { ...customer, label: 'Buyer' } } } })
    await settle()
    expect([task(), state().amiss, shapeInHand(first)?.id]).toEqual(['start', null, customer.id])
    // Taken away, it is gone, and the card says so.
    useDoc.setState({ doc: { ...doc, nodes: {} } })
    await settle()
    expect([task(), state().amiss, shapeInHand(first)]).toEqual(['start', 'The shape this task needs is gone.', null])
  })

  it('says a task’s own sentence, and offers "Put it back", for as long as the drawing is not what the task says it builds on', async () => {
    await start('factoryByKeys')
    const customer = Object.values(useDoc.getState().doc.nodes)[0]
    const mark = (nodeIds: string[]): void => useUI.setState({ selection: { nodeIds, edgeIds: [] } })
    // The first task is done once its shape is marked; the second builds on that mark.
    mark([customer.id])
    await settle()
    const said = state().tutorial!.tasks[1].ground?.say
    expect([task(), state().amiss, typeof said]).toEqual(['pick', null, 'string'])
    mark([])
    await settle()
    expect([task(), state().amiss]).toEqual(['pick', said])
    expect(footButtons({ phase: state().phase, amiss: state().amiss !== null, next: false, wayBack: false })[0]).toBe('putBack')
    mark([customer.id])
    await settle()
    expect([task(), state().amiss]).toEqual(['pick', null])
  })

  it('says how the name is opened again once it was closed with no name typed', async () => {
    await start('firstSteps', 4)
    expect([task(), state().note]).toEqual(['name', null])
    // Enter alone, or Escape: the editor closes, the name stays "Box" and the shape stays marked.
    useUI.setState({ editing: null })
    await settle()
    expect([task(), state().note]).toEqual(['name', 'The name is closed. Press {edit.text} to open it again.'])
    // A press on the empty stage: nothing is marked.
    useUI.setState({ selection: { nodeIds: [], edgeIds: [] } })
    await settle()
    expect(state().note).toBe('The name is closed. Select the shape named Box and press {edit.text} to open it again.')
    // Open again: nothing more is said.
    const box = Object.values(useDoc.getState().doc.nodes).find((node) => node.label === 'Box')!
    useUI.setState({ selection: { nodeIds: [box.id], edgeIds: [] }, editing: { type: 'node', id: box.id } })
    await settle()
    expect(state().note).toBeNull()
  })

  it('says where the name is typed while the shape’s options stand: an Enter on the closed name opens them', async () => {
    await start('firstSteps', 4)
    useUI.setState({ editing: null, dialog: 'shapeOptions' })
    await settle()
    expect([task(), state().note]).toEqual(['name', 'Its options are open. Type the name in the field "Name" and press Enter, or press Esc to close them.'])
    // The options of another shape (a press on Pack, then Enter): a name typed there would be Pack's.
    const nodes = Object.values(useDoc.getState().doc.nodes)
    useUI.setState({ selection: { nodeIds: [nodes.find((node) => node.label === 'Pack')!.id], edgeIds: [] } })
    await settle()
    expect(state().note).toBe('The options that are open are not of the shape named Box. Press Esc to close them, select that shape and press {edit.text}.')
    useUI.setState({ selection: { nodeIds: [nodes.find((node) => node.label === 'Box')!.id], edgeIds: [] } })
    // Esc closed them: the name is closed, and the card says how it is opened on the shape.
    useUI.setState({ dialog: null })
    await settle()
    expect(state().note).toBe('The name is closed. Press {edit.text} to open it again.')
  })

  it('puts the drawing back ONCE MORE where a key or a press of the person\'s own came while it was being put back; a hand that never rests holds nothing up for good', async () => {
    // Outside an opening a key of the person's is nothing to the engine.
    personActed()
    expect(await start('firstSteps', 2)).toBe(true)
    expect(session.put).toBe(1)
    end()
    session.put = 0
    // While the drawing is being put back a key of the person's own takes Pack away.
    let came = 0
    session.onPut = () => {
      came++
      if (came > 1) return
      const { doc } = useDoc.getState()
      const nodes = { ...doc.nodes }
      delete nodes[pack().id]
      useDoc.setState({ doc: { ...doc, nodes, edges: {} } })
      personActed()
    }
    expect(await start('firstSteps', 2)).toBe(true)
    // Put back, and once more: the task begins on the drawing as it begins.
    expect([came, session.put]).toEqual([2, 2])
    expect([state().phase, task()]).toEqual(['task', 'select'])
    expect(shapes()).toEqual(['Order', 'Pack'])
    expect(useUI.getState().selection.nodeIds).toEqual([])
    // Said once, and nothing was counted done.
    expect([state().begun, state().finished]).toEqual([1, 0])
    // "Back" opens the same way.
    session.put = 0
    came = 0
    DO.select()
    await settle()
    expect(task()).toBe('join')
    back()
    await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'select']))
    expect(session.put).toBe(2)
    expect(shapes()).toEqual(['Order', 'Pack'])
    // A hand that never rests (a key comes every time the drawing is put back): put back a few times more,
    // and then the task begins all the same.
    session.put = 0
    session.onPut = () => personActed()
    putBack()
    await vi.waitFor(() => expect([state().phase, session.put]).toEqual(['task', 1 + LIMITS.again]))
    expect(task()).toBe('select')
    // With no key meanwhile the drawing is put back once.
    session.onPut = null
    session.put = 0
    putBack()
    await vi.waitFor(() => expect([state().phase, session.put]).toEqual(['task', 1]))
  })

  it('waits a moment only for hands that do not rest while the drawing is put back: the card\'s buttons are not held for as long as the keys come', async () => {
    await start('firstSteps', 2)
    // Hands are still after a minute without a key, and are waited for 40 ms at the most.
    LIMITS.quiet = 60_000
    LIMITS.still = 40
    session.put = 0
    // A key comes every time the drawing is put back.
    session.onPut = () => personActed()
    const from = Date.now()
    putBack()
    expect(state().phase).toBe('opening')
    await vi.waitFor(() => expect([state().phase, session.put]).toEqual(['task', 1 + LIMITS.again]), { timeout: 4_000 })
    // Put back a few times more, each after that moment: the hands were waited for each time, and never for the minute.
    const took = Date.now() - from
    // By the clock: the tutorial waits on real timers for the hands to rest, and how long it waited is what is held.
    expect(took).toBeGreaterThanOrEqual(LIMITS.again * LIMITS.still - 5)
    expect(took).toBeLessThan(3_000)
    expect(task()).toBe('select')
    // Hands that rest are waited for until they have: no longer than it takes.
    LIMITS.quiet = 0
    LIMITS.still = 60_000
    session.put = 0
    putBack()
    await vi.waitFor(() => expect([state().phase, session.put]).toEqual(['task', 1 + LIMITS.again]), { timeout: 4_000 })
  })

  describe('with something the person took into their hands while the drawing was being put back', () => {
    it.each([
      ['the list of commands', (): void => useUI.getState().openDialog('palette'), (): void => useUI.getState().openDialog(null)],
      ['a name the person began to type on a shape', (): void => useUI.setState({ editing: { type: 'node', id: pack().id } }), (): void => useUI.setState({ editing: null })],
    ] as const)('does not put the drawing back once more under %s: it waits until the person has let go of it', async (_what, take, letGo) => {
      await start('firstSteps', 2)
      session.put = 0
      putBack()
      // The stage is set and the drawing is still being put back: a key of the person's own, and what it opened.
      personActed()
      take()
      const taken = { dialog: useUI.getState().dialog, editing: useUI.getState().editing }
      await pause(60)
      expect([{ dialog: useUI.getState().dialog, editing: useUI.getState().editing }, state().phase, session.put]).toEqual([taken, 'opening', 1])
      letGo()
      await vi.waitFor(() => expect([state().phase, session.put]).toEqual(['task', 2]))
      expect([task(), useUI.getState().dialog, useUI.getState().editing]).toEqual(['select', null, null])
    })

    it.each([
      ['the list of commands', (): void => useUI.getState().openDialog('palette'), (): void => useUI.getState().openDialog(null), 'dialog', 'The tutorial “First steps” goes on when you close this.'],
      ['a name the person began to type on a shape', (): void => useUI.setState({ editing: { type: 'node', id: pack().id } }), (): void => useUI.setState({ editing: null }), 'name', 'The tutorial “First steps” goes on when you finish typing this name.'],
    ] as const)('says that the tutorial waits, in the app\'s ordinary voice and on the card, while it waits for %s; both go as the drawing is put back once more', async (_what, take, letGo, held, sentence) => {
      await start('firstSteps', 2)
      putBack()
      personActed()
      take()
      await vi.waitFor(() => expect(state().waitsFor).toBe(held))
      expect([state().phase, voice()]).toEqual(['opening', [sentence]])
      letGo()
      await vi.waitFor(() => expect(state().phase).toBe('task'))
      expect([state().waitsFor, voice()]).toEqual([null, []])
    })

    it('does not wait for the name the task itself begins with: the keys of the task before left it open, whatever key of the person\'s came meanwhile', async () => {
      await start('firstSteps', 4)
      session.put = 0
      // A key of the person's own as the drawing is first put back.
      session.onPut = () => {
        if (session.put === 1) personActed()
      }
      putBack()
      await vi.waitFor(() => expect([state().phase, session.put]).toEqual(['task', 2]))
      expect([task(), useUI.getState().editing]).toEqual(['name', expect.objectContaining({ type: 'node' })])
    })

    it.each([
      ['the first key of the tasks before has run: neither the selection nor the connected shape and its name follow under their list', 'view.zoomIn', ['Order', 'Pack']],
      ['the lesson\'s own keys have opened a name: that name is the lesson\'s, and is not waited for as theirs', 'insert.connected.east', ['Order', 'Pack', 'Box']],
    ] as const)('carries nothing more of the round out once a key of the person\'s own has come, as %s; the drawing is put back once more when they have let go of what that key opened', async (_when, after, drawn) => {
      await start('firstSteps', 4)
      session.put = 0
      // A key of the person's own and the list of commands it opens, between a key of the lesson's and its next:
      // a frame asked for as the lesson's key runs comes before the frame the engine waits between two keys.
      onTestFinished(
        onCommandRan((id) => {
          if (id !== after || session.put !== 1) return
          setTimeout(() => {
            personActed()
            useUI.getState().openDialog('palette')
          }, 0)
        }),
      )
      putBack()
      await vi.waitFor(() => expect(useUI.getState().dialog).toBe('palette'))
      await pause(60)
      // The round ended at their key: the drawing is as the lesson's keys had left it by then, and their list stands.
      expect([shapes(), state().phase, session.put, useUI.getState().dialog]).toEqual([drawn, 'opening', 1, 'palette'])
      useUI.getState().openDialog(null)
      await vi.waitFor(() => expect([state().phase, session.put]).toEqual(['task', 2]))
      expect([task(), shapes(), useUI.getState().dialog, useUI.getState().editing]).toEqual(['name', ['Order', 'Pack', 'Box'], null, expect.objectContaining({ type: 'node' })])
    })
  })

  it('carries nothing more of a task out for "Do it for me" once a key of the person\'s own has come between two of its keys: the next one does not go into what that key opened; the drawing is put back once more and the task done for them when they have let go of it', async () => {
    await start('firstSteps', 3)
    // "First steps" has no task of two keys that needs no field to type in: for this case the connected shape's
    // task has the fit's key as its second.
    const join = state().tutorial!.tasks[2]
    const { keys } = join
    join.keys = [...keys, { run: 'view.fit' }]
    onTestFinished(() => void (join.keys = keys))
    let fits = 0
    onTestFinished(onCommandRan((id) => void (id === 'view.fit' && fits++)))
    session.put = 0
    // A key of the person's own and the list of commands it opens, between the task's first key and its next:
    // a frame asked for as the lesson's key runs comes before the frame the engine waits between two keys.
    onTestFinished(
      onCommandRan((id) => {
        if (id !== 'insert.connected.east' || session.put !== 1) return
        setTimeout(() => {
          personActed()
          useUI.getState().openDialog('palette')
        }, 0)
      }),
    )
    const done = doIt()
    await vi.waitFor(() => expect(useUI.getState().dialog).toBe('palette'))
    await pause(60)
    // The task's next key was not carried out under their list, which stands; the card waits as while the drawing is put back.
    expect([fits, useUI.getState().dialog, state().phase, task(), session.put]).toEqual([0, 'palette', 'opening', 'join', 1])
    useUI.getState().openDialog(null)
    // Put back once more and done for them, both keys: the same end as from any state.
    expect(await done).toBe(true)
    await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'name']))
    expect([fits, session.put, shapes(), state().doing, useUI.getState().dialog]).toEqual([1, 2, ['Order', 'Pack', 'Box'], false, null])
  })

  it('does not take the stage\'s own move for the task\'s thing: the view moves by itself just after the fit\'s task began, a key that is no command is released, and the task is still in hand', async () => {
    registerCommands([{ id: 'view.fit', title: 'view.fit', group: 'Help', run: () => undefined }])
    await start('firstSteps', 4)
    // The fit was pressed during the name's task: the whole drawing is on the stage as the fit's task begins.
    stage.whole = true
    DO.name()
    await settle()
    expect(task()).toBe('fit')
    // The card is one line lower now, and the stage frames the drawing anew by itself: it stands elsewhere, and
    // its zoom may be another. No fit was pressed.
    stage.at = 9
    useUI.setState({ zoomPercent: useUI.getState().zoomPercent - 1 })
    await settle()
    expect(task()).toBe('fit')
    // A key that is no command is released, a click lands on an empty place: the engine asks again, a frame after.
    check()
    check()
    expect([task(), state().finished]).toEqual(['fit', 1])
    // The person moves the view themselves, the whole drawing still on the stage: that is not the fit either.
    stage.at = 40
    useUI.setState({ zoomPercent: useUI.getState().zoomPercent + 12 })
    await settle()
    check()
    expect(task()).toBe('fit')
    // The fit's own command does it.
    expect(runCommand('view.fit')).toBe(true)
    expect([task(), state().finished]).toEqual(['play', 2])
  })

  it('sees a task done whose key changes nothing the state shows, the moment its command ran while the app stands as the task asks', async () => {
    const heard: string[] = []
    const stop = onCommandRan((id) => heard.push(id))
    // A fit and another command that change nothing at all: the view already stands as the key leaves it.
    registerCommands([
      { id: 'view.fit', title: 'view.fit', group: 'Help', run: () => undefined },
      { id: 'view.other', title: 'view.other', group: 'Help', run: () => undefined },
      { id: 'view.cannot', title: 'view.cannot', group: 'Help', run: () => undefined, enabled: () => false },
    ])
    try {
      await start('firstSteps', 4)
      // The whole drawing is on the stage as the fit's task begins (the fit's button was pressed during the name's).
      stage.whole = true
      DO.name()
      await settle()
      expect(task()).toBe('fit')
      // The listener heard the commands the opening carried out for the tasks before, as it hears every command.
      expect(heard).toEqual(['view.zoomIn', 'insert.connected.east'])
      heard.length = 0
      // Another command that ran is not the task's; one that cannot run did not run at all.
      expect(runCommand('view.other')).toBe(true)
      expect(runCommand('view.cannot')).toBe(false)
      await settle()
      expect(task()).toBe('fit')
      expect(heard).toEqual(['view.other'])
      // The task's own command, run while the drawing is NOT whole on the stage: the app does not stand as the task asks.
      stage.whole = false
      expect(runCommand('view.fit')).toBe(true)
      await settle()
      expect(task()).toBe('fit')
      // Run while it is: done at once, though no store changed.
      stage.whole = true
      const ui = useUI.getState()
      expect(runCommand('view.fit')).toBe(true)
      expect(useUI.getState().zoomPercent).toBe(ui.zoomPercent)
      expect(task()).toBe('play')
      expect(state().finished).toBe(2)
      expect(heard).toEqual(['view.other', 'view.fit', 'view.fit'])
      // A task that names no such thing is not done by its command having run: Play is seen by what it does.
      registerCommands([{ id: 'run.toggle', title: 'run.toggle', group: 'Help', run: () => undefined }])
      expect(runCommand('run.toggle')).toBe(true)
      await settle()
      expect(task()).toBe('play')
    } finally {
      stop()
      unregisterCommands(['view.other', 'view.cannot'])
    }
    // Nobody is told once they stopped listening.
    runCommand('view.fit')
    expect(heard).toHaveLength(4)
  })

  it('sees the fit done by ONE press where the whole drawing showed as the task began and was moved off the stage by hand: its command ran since the task began, and the app stands as the task asks a moment after', async () => {
    // The fit glides: as the command has run a shape is still off the stage, and nothing has changed yet.
    registerCommands([{ id: 'view.fit', title: 'view.fit', group: 'Help', run: () => undefined }])
    await start('firstSteps', 4)
    // The fit was pressed during the name's task: the whole drawing is on the stage as the fit's task begins.
    stage.whole = true
    DO.name()
    await settle()
    expect(task()).toBe('fit')
    // The wheel, six notches: shapes leave the stage. And back by the wheel: the whole drawing shows again, and
    // no fit was pressed since the task began. Neither is the task's thing.
    stage.whole = false
    useUI.setState({ zoomPercent: 388 })
    await settle()
    stage.whole = true
    useUI.setState({ zoomPercent: 100 })
    await settle()
    expect([task(), state().finished]).toEqual(['fit', 1])
    stage.whole = false
    useUI.setState({ zoomPercent: 388 })
    await settle()
    // The fit, once. As it has run the view is only on its way.
    expect(runCommand('view.fit')).toBe(true)
    await settle()
    expect(task()).toBe('fit')
    // The view arrives (the zoom changes as it moves): the whole drawing is on the stage. No second press.
    useUI.setState({ zoomPercent: 240 })
    await settle()
    expect(task()).toBe('fit')
    stage.whole = true
    useUI.setState({ zoomPercent: 100 })
    await settle()
    expect([task(), state().finished]).toEqual(['play', 2])
  })

  it('asks once more when the view has come to rest after the task\'s command ran: a fit that only pans changes nothing a store holds', async () => {
    registerCommands([{ id: 'view.fit', title: 'view.fit', group: 'Help', run: () => undefined }])
    await start('firstSteps', 4)
    stage.whole = true
    DO.name()
    await settle()
    expect(task()).toBe('fit')
    // The person drags the drawing off the stage: the zoom is the same, no store changes.
    stage.whole = false
    // The camera glides for five frames after the fit and has then arrived: each time it is asked it stands elsewhere.
    let reads = 0
    const was = bridge.camera
    bridge.camera = {
      getPose: () => {
        reads++
        if (reads >= 5) stage.whole = true
        const at = Math.min(reads, 5) * 10
        return { position: [at, 100, 0], target: [at, 0, 0], projection: 'orthographic', zoom: 1 }
      },
    } as unknown as CameraApi
    LIMITS.wait = 5_000
    try {
      const ui = useUI.getState()
      expect(runCommand('view.fit')).toBe(true)
      // Not done as the command has run: a shape is still off the stage.
      expect(task()).toBe('fit')
      await vi.waitFor(() => expect([task(), state().finished]).toEqual(['play', 2]))
      // It was asked when the camera had stood still for two frames running, and no store had changed.
      expect(reads).toBeGreaterThanOrEqual(7)
      expect(useUI.getState().zoomPercent).toBe(ui.zoomPercent)
    } finally {
      bridge.camera = was
    }
  })

  it('can be left while the drawing is being put back: the putting back stops, the task that was being opened is remembered, and going on opens it anew', async () => {
    await start('firstSteps', 3)
    expect(task()).toBe('join')
    session.put = 0
    // "Back": the drawing is being put back for the task before.
    back()
    expect([state().phase, state().task]).toEqual(['opening', 1])
    leave()
    expect([state().phase, state().task]).toEqual(['left', 1])
    // The card says "Left at 2 of 9": the list says the same.
    expect(readProgress().left).toEqual({ firstSteps: 2 })
    await new Promise((resolve) => setTimeout(resolve, 30))
    // The putting back stopped where it was: nothing more was put on the stage and no task began.
    expect([state().phase, session.put]).toEqual(['left', 1])
    // "Continue" opens the task anew, on a drawing as that task begins.
    resume()
    await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'select']))
    expect(session.put).toBe(2)
    expect(shapes()).toEqual(['Order', 'Pack'])
    expect(useUI.getState().selection.nodeIds).toEqual([])
    expect(readProgress().left).toEqual({ firstSteps: 2 })
  })

  describe('in a narrow window, where a page starts the side panel closed (./freshStage.test.ts holds the rule)', () => {
    const CLOSED = { layers: false, inspector: false }
    /** The person opens the panel there: it floats over the stage, the card's buttons and the ringed control. */
    const personOpensPanel = (): void => useUI.setState({ panels: { layers: true, inspector: true } })

    beforeEach(() => {
      vi.stubGlobal('matchMedia', () => ({ matches: true }))
    })

    it('a tutorial starts with the panel closed', async () => {
      personOpensPanel()
      expect(await start('firstSteps', 2)).toBe(true)
      expect(useUI.getState().panels).toEqual(CLOSED)
    })

    it('"Put it back" closes the panel again', async () => {
      await start('firstSteps', 2)
      personOpensPanel()
      putBack()
      await vi.waitFor(() => expect(state().phase).toBe('task'))
      expect(useUI.getState().panels).toEqual(CLOSED)
    })

    it('"Back" closes the panel again', async () => {
      await start('firstSteps', 2)
      personOpensPanel()
      back()
      await vi.waitFor(() => expect([state().phase, task()]).toEqual(['task', 'zoom']))
      expect(useUI.getState().panels).toEqual(CLOSED)
    })
  })

  it('carries nothing out once the tab is no practice session', async () => {
    await start('firstSteps', 2)
    session.practice = false
    const before = useDoc.getState()
    back()
    putBack()
    expect(await doIt()).toBe(false)
    await settle()
    expect(useDoc.getState().doc).toBe(before.doc)
    expect(useDoc.getState().past).toBe(before.past)
    expect(useDoc.getState().future).toBe(before.future)
  })
})

describe('outside a practice session', () => {
  it('ends the tutorial the moment another diagram is asked onto the stage: nothing is carried out, what was left stays', async () => {
    await start('firstSteps')
    DO.zoom()
    await settle()
    // File, New: the session ends before the other diagram is in the store.
    session.practice = false
    const other = { ...useDoc.getState().doc, id: 'd_other', name: 'Untitled diagram' }
    useDoc.setState({ doc: other, past: [], future: [] })
    expect(state().phase).toBe('none')
    expect(state().tutorial).toBeNull()
    expect(running()).toBe(false)
    expect(readProgress().left).toEqual({ firstSteps: 2 })
    const now = useDoc.getState()
    DO.select()
    await settle()
    resume()
    expect(state().phase).toBe('none')
    expect(useDoc.getState().doc).toBe(now.doc)
    expect(await start('firstSteps')).toBe(false)
    // One drawing was asked for and put, as the tutorial opened; none since the session ended.
    expect([session.asked, session.put]).toEqual([1, 1])
  })
})
