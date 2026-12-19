import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openScenario, useRun } from '../../factory'
import { takeRunOff } from '../../factory/runStore'
import { hasLoad } from '../../model/factory'
import { docOf } from '../../sim/testkit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { FactoryView } from '../../store/uiStore'
import { enteredView, startViewLifecycle, syncViewLifecycle } from './lifecycle'
import { registerFactoryView } from './slots'
import { viewMotion } from './views'

let calls: string[] = []
let undo: Array<() => void> = []
let stop: () => void = () => {}

/** Registers a view whose `enter` and `leave` write themselves down. */
function watch(view: FactoryView): void {
  undo.push(
    registerFactoryView(view, {
      enter: () => calls.push(`enter ${view}`),
      leave: () => calls.push(`leave ${view}`),
    }),
  )
}

beforeEach(async () => {
  calls = []
  undo = []
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true })
  useRun.setState({ motion: 'beats' })
  stop = startViewLifecycle()
  // The first look comes after the modules of the app have loaded.
  await Promise.resolve()
})

afterEach(() => {
  stop()
  for (const take of undo) take()
})

describe('entering and leaving a view', () => {
  it('enters the view that is open when the app starts', () => {
    expect(enteredView()).toBe('build')
  })

  it('calls enter when a view opens and leave when another opens, once each', () => {
    watch('story')
    watch('simulate')
    useUI.getState().setFactoryView('story')
    expect(calls).toEqual(['enter story'])
    useUI.getState().setFactoryView('simulate')
    expect(calls).toEqual(['enter story', 'leave story', 'enter simulate'])
    // Asking for the view that is open already changes nothing.
    useUI.getState().setFactoryView('simulate')
    syncViewLifecycle()
    expect(calls).toHaveLength(3)
  })

  it('leaves the view when the interface is left and enters it again on the way back', () => {
    watch('story')
    useUI.getState().setFactoryView('story')
    useUI.getState().setAppMode('basic')
    expect(calls).toEqual(['enter story', 'leave story'])
    expect(enteredView()).toBeNull()
    useUI.getState().setAppMode('factory')
    expect(calls).toEqual(['enter story', 'leave story', 'enter story'])
  })

  it('keeps the view entered while the interface is hidden', () => {
    watch('story')
    useUI.getState().setFactoryView('story')
    useUI.getState().setShowUI(false)
    useUI.getState().setShowUI(true)
    expect(calls).toEqual(['enter story'])
  })

  it('sets the motion each view opens with, before its enter', () => {
    const seen: string[] = []
    undo.push(registerFactoryView('simulate', { enter: () => seen.push(useRun.getState().motion) }))
    useUI.getState().setFactoryView('simulate')
    expect(seen).toEqual(['time'])
    expect(useRun.getState().motion).toBe('time')
    useUI.getState().setFactoryView('story')
    expect(useRun.getState().motion).toBe('beats')
    for (const view of ['build', 'story', 'simulate', 'observe'] as const) {
      expect(viewMotion(view)).toBe(view === 'build' || view === 'story' ? 'beats' : 'time')
    }
  })

  it('lets a view choose another motion in its enter', () => {
    undo.push(registerFactoryView('observe', { enter: () => useRun.getState().setMotion('beats') }))
    useUI.getState().setFactoryView('observe')
    expect(useRun.getState().motion).toBe('beats')
  })

  it('puts the motion back when the interface is entered again', () => {
    useUI.getState().setFactoryView('simulate')
    useUI.getState().setAppMode('basic')
    useRun.getState().setMotion('beats')
    useUI.getState().setAppMode('factory')
    expect(useRun.getState().motion).toBe('time')
  })

  it('enters a view that registers while it is open, once the registering is over, and leaves the parts it replaces', async () => {
    useUI.getState().setFactoryView('story')
    watch('story')
    // Not in the middle of the registering: the view's module may not have finished loading.
    expect(calls).toEqual([])
    await Promise.resolve()
    expect(calls).toEqual(['enter story'])
    // Registered again (a hot reload): the old parts are left, the new ones entered, and the motion is kept.
    useRun.getState().setMotion('time')
    watch('story')
    await Promise.resolve()
    expect(calls).toEqual(['enter story', 'leave story', 'enter story'])
    expect(useRun.getState().motion).toBe('time')
    // Another look changes nothing.
    syncViewLifecycle()
    expect(calls).toHaveLength(3)
  })

  it('enters a view that registers while it is open and the interface is hidden, and leaves it when its parts are taken back', async () => {
    useUI.getState().setFactoryView('story')
    useUI.getState().setShowUI(false)
    const take = registerFactoryView('story', {
      enter: () => calls.push('enter story'),
      leave: () => calls.push('leave story'),
    })
    await Promise.resolve()
    expect(calls).toEqual(['enter story'])
    take()
    await Promise.resolve()
    expect(calls).toEqual(['enter story', 'leave story'])
    // A view that registers while another is open waits for its turn.
    watch('simulate')
    await Promise.resolve()
    expect(calls).toHaveLength(2)
  })

  it('survives a view whose enter or leave throws', () => {
    undo.push(
      registerFactoryView('story', {
        enter: () => {
          throw new Error('broken enter')
        },
        leave: () => {
          throw new Error('broken leave')
        },
      }),
    )
    watch('simulate')
    const errors: unknown[] = []
    const original = console.error
    console.error = (...args: unknown[]) => errors.push(args)
    try {
      useUI.getState().setFactoryView('story')
      useUI.getState().setFactoryView('simulate')
    } finally {
      console.error = original
    }
    expect(errors).toHaveLength(2)
    expect(calls).toEqual(['enter simulate'])
    expect(enteredView()).toBe('simulate')
  })
})

/*
 * What a view plays and its first run (docs/design/ai-factory-spec.md, 2.3 and 5.3). The lifecycle only says
 * what the view registered: the store's two actions are replaced by ones that write themselves down, so that
 * the order is seen and nothing is worked out. What the store makes of a wish is its own to test.
 */
describe('the part a view plays, and its first run', () => {
  beforeEach(() => {
    const { wantPart, ensure } = useRun.getState()
    useRun.setState({
      wantPart: (part) => void calls.push(`part ${part}`),
      ensure: () => void calls.push('ensure'),
    })
    undo.push(() => useRun.setState({ wantPart, ensure }))
  })

  it('says the part the view registered before its enter, and asks for a run after it', () => {
    undo.push(
      registerFactoryView('simulate', {
        part: 'load',
        needsRun: true,
        enter: () => calls.push('enter simulate'),
        leave: () => calls.push('leave simulate'),
      }),
    )
    useUI.getState().setFactoryView('simulate')
    expect(calls).toEqual(['part load', 'enter simulate', 'ensure'])
  })

  it('takes a view that registered no part to play the lead, and asks for no run for a view that does not need one', () => {
    watch('story')
    useUI.getState().setFactoryView('story')
    expect(calls).toEqual(['part lead', 'enter story'])
  })

  it('passes on that a view keeps what is on the stage', () => {
    undo.push(registerFactoryView('observe', { part: 'keep', needsRun: true }))
    useUI.getState().setFactoryView('observe')
    expect(calls).toEqual(['part keep', 'ensure'])
  })

  it('asks the next view nothing before the leave of the one that closes has returned', () => {
    watch('story')
    undo.push(
      registerFactoryView('simulate', {
        part: 'load',
        needsRun: true,
        enter: () => calls.push('enter simulate'),
      }),
    )
    useUI.getState().setFactoryView('story')
    calls = []
    useUI.getState().setFactoryView('simulate')
    expect(calls).toEqual(['leave story', 'part load', 'enter simulate', 'ensure'])
  })

  it('leaves the part alone for a view that has registered nothing yet, and says its part when it registers', async () => {
    // As when the app starts: the view is open and its module is still loading.
    useUI.getState().setFactoryView('observe')
    expect(calls).toEqual(['part keep'])
    undo.push(registerFactoryView('observe', { part: 'load', needsRun: true, enter: () => calls.push('enter observe') }))
    await Promise.resolve()
    expect(calls).toEqual(['part keep', 'part load', 'enter observe', 'ensure'])
  })

  it('says nothing in Basic, and says the part again when the interface comes back', () => {
    undo.push(registerFactoryView('story', { part: 'lead', needsRun: true }))
    useUI.getState().setFactoryView('story')
    calls = []
    useUI.getState().setAppMode('basic')
    expect(calls).toEqual([])
    useUI.getState().setAppMode('factory')
    expect(calls).toEqual(['part lead', 'ensure'])
  })

  it('says the part again, and asks for a run again, when the open view registers its parts anew', async () => {
    undo.push(registerFactoryView('story', { part: 'lead', needsRun: true }))
    useUI.getState().setFactoryView('story')
    calls = []
    undo.push(registerFactoryView('story', { part: 'lead', needsRun: true, enter: () => calls.push('enter story') }))
    await Promise.resolve()
    expect(calls).toEqual(['part lead', 'enter story', 'ensure'])
  })

  it('never sets the part itself: the store keeps the wish, and applies it', async () => {
    const { setPart } = useRun.getState()
    useRun.setState({ setPart: (part) => void calls.push(`setPart ${part}`) })
    undo.push(() => useRun.setState({ setPart }))
    undo.push(registerFactoryView('build', { part: 'lead' }))
    undo.push(registerFactoryView('story', { part: 'lead', needsRun: true }))
    undo.push(registerFactoryView('simulate', { part: 'load', needsRun: true }))
    undo.push(registerFactoryView('observe', { part: 'keep', needsRun: true }))
    await Promise.resolve()
    for (const view of ['story', 'simulate', 'observe', 'build'] as const) useUI.getState().setFactoryView(view)
    useUI.getState().setAppMode('basic')
    useUI.getState().setAppMode('factory')
    expect(calls.filter((call) => call.startsWith('setPart'))).toEqual([])
    expect(calls.filter((call) => call.startsWith('part'))).toEqual([
      'part lead',
      'part lead',
      'part load',
      'part keep',
      'part lead',
      'part lead',
    ])
  })

  it('asks for a run only for a view that needs one, and only after its enter', () => {
    undo.push(registerFactoryView('story', { enter: () => calls.push('enter story') }))
    undo.push(registerFactoryView('observe', { needsRun: true, enter: () => calls.push('enter observe') }))
    useUI.getState().setFactoryView('story')
    expect(calls).toEqual(['part lead', 'enter story'])
    calls = []
    useUI.getState().setFactoryView('observe')
    expect(calls).toEqual(['part lead', 'enter observe', 'ensure'])
  })

  it('has cleared what the view that closes put on the stage before the next view is asked anything', () => {
    // What a view leaves behind is its own to take away in `leave`: the next view's part and enter come after.
    const seen: string[] = []
    let plates = 0
    undo.push(
      registerFactoryView('simulate', {
        enter: () => void (plates = 3),
        leave: () => void (plates = 0),
      }),
    )
    undo.push(registerFactoryView('observe', { part: 'keep', enter: () => seen.push(`plates ${plates}`) }))
    useUI.getState().setFactoryView('simulate')
    expect(plates).toBe(3)
    useUI.getState().setFactoryView('observe')
    expect(seen).toEqual(['plates 0'])
  })
})

/*
 * How a view's dock starts (docs/design/ai-factory-spec.md, 2.9 and 5.7). Here there is no browser, so nothing
 * was kept for any view and no window is low: every dock starts as its view registers it. What a browser keeps,
 * a low window and a window that changes its size are opening.test.tsx's.
 */
describe('the start of a view\'s dock', () => {
  const closed = { open: false, height: 240 }

  beforeEach(async () => {
    // A page load: the docks as the store starts them, read before the lifecycle begins to follow them.
    stop()
    useUI.setState({ dock: { build: { ...closed }, story: { ...closed }, simulate: { ...closed }, observe: { ...closed }, bottleneck: { ...closed }, movie: { ...closed }, phases: { ...closed } } })
    stop = startViewLifecycle()
    await Promise.resolve()
  })

  it('gives a dock the start its view registered, when the view registers', async () => {
    undo.push(registerFactoryView('observe', { dock: { open: true, height: 280 } }))
    await Promise.resolve()
    expect(useUI.getState().dock.observe).toEqual({ open: true, height: 280 })
    // The others are as they were.
    expect(useUI.getState().dock.build).toEqual(closed)
  })

  it('has the dock as it starts before the view is entered', async () => {
    const seen: unknown[] = []
    useUI.getState().setFactoryView('story')
    undo.push(
      registerFactoryView('story', {
        dock: { open: true, height: 132 },
        enter: () => seen.push(useUI.getState().dock.story),
      }),
    )
    await Promise.resolve()
    expect(seen).toEqual([{ open: true, height: 132 }])
  })

  it('starts a dock closed at the standard height for a view that says nothing of it', async () => {
    // A page that begins with something else in the store for a view nobody has chosen for.
    stop()
    useUI.setState({ dock: { ...useUI.getState().dock, simulate: { open: true, height: 300 } } })
    stop = startViewLifecycle()
    await Promise.resolve()
    undo.push(registerFactoryView('simulate', { enter: () => {} }))
    await Promise.resolve()
    expect(useUI.getState().dock.simulate).toEqual(closed)
  })

  it('leaves a dock the person has changed as they left it, whatever the view registers afterwards', async () => {
    undo.push(registerFactoryView('build', { dock: { open: false, height: 240 } }))
    await Promise.resolve()
    // Y, or the edge: the person opens Build's dock and makes it taller.
    useUI.getState().setDock({ open: true, height: 300 })
    undo.push(registerFactoryView('build', { dock: { open: false, height: 200 } }))
    await Promise.resolve()
    expect(useUI.getState().dock.build).toEqual({ open: true, height: 300 })
  })

  it('follows a view that registers another start while nobody has changed its dock', async () => {
    undo.push(registerFactoryView('simulate', { dock: { open: false, height: 240 } }))
    await Promise.resolve()
    undo.push(registerFactoryView('simulate', { dock: { open: true, height: 160 } }))
    await Promise.resolve()
    expect(useUI.getState().dock.simulate).toEqual({ open: true, height: 160 })
  })
})

describe('opening a view, with the store as it is', () => {
  it('sets the part the view plays and never changes the scenario in hand', () => {
    undo.push(registerFactoryView('build', { part: 'lead' }))
    undo.push(registerFactoryView('story', { part: 'lead', needsRun: true }))
    undo.push(registerFactoryView('simulate', { part: 'load', needsRun: true }))
    undo.push(registerFactoryView('observe', { part: 'keep', needsRun: true }))
    const inHand = useUI.getState().scenarioId
    const scenario = openScenario().id
    useUI.getState().setFactoryView('story')
    expect(useRun.getState().part).toBe('lead')
    // The load only when the scenario in hand has one: with none, the lead stays on the stage.
    useUI.getState().setFactoryView('simulate')
    const played = hasLoad(openScenario()) ? 'load' : 'lead'
    expect(useRun.getState().part).toBe(played)
    // Observe reads whichever part was on the stage last.
    useUI.getState().setFactoryView('observe')
    expect(useRun.getState().part).toBe(played)
    useUI.getState().setFactoryView('build')
    expect(useRun.getState().part).toBe('lead')
    useUI.getState().setFactoryView('observe')
    expect(useRun.getState().part).toBe('lead')
    expect(useUI.getState().scenarioId).toBe(inHand)
    expect(openScenario().id).toBe(scenario)
  })

  it('says the part once: the store plays the load the moment the scenario in hand gains one, and the lead again when it loses it', () => {
    const before = useDoc.getState().doc
    undo.push(() => {
      useUI.getState().setScenario(null)
      useDoc.getState().setDocument(before)
    })
    undo.push(registerFactoryView('story', { part: 'lead', needsRun: true }))
    undo.push(registerFactoryView('simulate', { part: 'load', needsRun: true }))
    // A scenario that sends one piece of work: Shift+3 keeps the lead on the stage (2.3; 16, check 19).
    const one = useDoc.getState().addScenario({ name: 'One ticket' })
    useUI.getState().setScenario(one)
    useUI.getState().setFactoryView('simulate')
    expect(hasLoad(openScenario())).toBe(false)
    expect(useRun.getState().part).toBe('lead')
    // "Keep work arriving for the whole run": the same scenario gains a load, and nobody asks the lifecycle again.
    const asked: string[] = []
    const { wantPart } = useRun.getState()
    useRun.setState({ wantPart: (part) => void asked.push(part) })
    undo.push(() => useRun.setState({ wantPart }))
    useDoc.getState().updateScenario(one, (draft) => {
      draft.load = 'stream'
      draft.clock.lasts = 1200
    })
    expect(useRun.getState().part).toBe('load')
    expect(openScenario().id).toBe(one)
    // And when the load is taken away again, the lead.
    useDoc.getState().updateScenario(one, (draft) => {
      draft.load = 'one'
    })
    expect(useRun.getState().part).toBe('lead')
    expect(asked).toEqual([])
    expect(enteredView()).toBe('simulate')
    expect(openScenario().id).toBe(one)
  })
})

describe('a run that Story made, on a drawing that carries the mark `factory.picture` as on one that does not, with the store as it is', () => {
  const MARKS = ['marked', 'not marked'] as const
  const run = () => useRun.getState()

  /** Two shapes joined by a connector that carries work, with Build, Phases and Story as the app registers them. */
  function drawing(mark: 'marked' | 'not marked'): void {
    const before = useDoc.getState().doc
    undo.push(() => {
      takeRunOff()
      useDoc.getState().setDocument(before)
    })
    useDoc.getState().setDocument(docOf([{ id: 'a' }, { id: 'b', x: 240 }], [{ id: 'ab', source: 'a', target: 'b' }]))
    if (mark === 'marked') useDoc.getState().updateFactory({ picture: true })
    undo.push(registerFactoryView('build', { part: 'lead' }))
    undo.push(registerFactoryView('phases', { part: 'lead' }))
    undo.push(registerFactoryView('story', { part: 'lead', needsRun: true }))
  }

  /** Opens Story, which puts a run on the stage, and follows its piece of work. */
  function inStoryWithARun(): void {
    useUI.getState().setFactoryView('story')
    expect(run().run).not.toBeNull()
    run().follow(run().run!.items[0].case)
  }

  it.each(MARKS)('stays on the stage with its piece of work followed when Build or Phases is entered, on a drawing that is %s', (mark) => {
    drawing(mark)
    inStoryWithARun()
    const followed = run().followCase
    for (const view of ['build', 'phases'] as const) {
      useUI.getState().setFactoryView(view)
      expect([view, run().run !== null, run().followCase]).toEqual([view, true, followed])
    }
  })

  it.each(MARKS)('still stands in Build, paused, where its story played when Build was entered, on a drawing that is %s', (mark) => {
    drawing(mark)
    inStoryWithARun()
    run().play()
    expect(run().playing).toBe(true)
    useUI.getState().setFactoryView('build')
    expect([run().run !== null, run().playing]).toEqual([true, false])
  })

  it('has a run again back in Story, at the stop the story was left at', () => {
    drawing('marked')
    inStoryWithARun()
    run().seekBeat(0)
    expect(run().beat).toBe(0)
    useUI.getState().setFactoryView('build')
    useUI.getState().setFactoryView('story')
    expect([run().run !== null, run().beat, run().playing]).toEqual([true, 0, false])
  })

  it.each(MARKS)('stands back in Story at the stop it was left at once a shape was given another name in between, on a drawing that is %s', (mark) => {
    drawing(mark)
    inStoryWithARun()
    run().seekBeat(0)
    useUI.getState().setFactoryView('build')
    useDoc.getState().updateNode('a', { label: 'Another name' })
    useUI.getState().setFactoryView('story')
    expect([run().run !== null, run().beat]).toEqual([true, 0])
  })

  it.each(MARKS)('stays in Build and in Phases at the stop the story was left at, on a drawing that is %s', (mark) => {
    drawing(mark)
    inStoryWithARun()
    run().seekBeat(0)
    useUI.getState().setFactoryView('build')
    expect([run().run !== null, run().beat]).toEqual([true, 0])
    useUI.getState().setFactoryView('phases')
    expect([run().run !== null, run().beat]).toEqual([true, 0])
  })

  it('keeps the run under a view that has not said yet: nothing is registered for it', () => {
    drawing('marked')
    inStoryWithARun()
    useUI.getState().setFactoryView('movie')
    expect(run().run).not.toBeNull()
  })

  it('keeps a run that was handed in', () => {
    drawing('marked')
    inStoryWithARun()
    useRun.setState({ handed: true })
    undo.push(() => useRun.setState({ handed: false }))
    useUI.getState().setFactoryView('build')
    expect(run().run).not.toBeNull()
  })
})
