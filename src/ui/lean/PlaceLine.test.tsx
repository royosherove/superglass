// @vitest-environment jsdom
import { act, Profiler } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, sampleDocument } from '../../commands/defs/testkit'
import { getCommand, isEnabled, registerCommands, runCommand, shortcutLabel, unregisterCommands } from '../../commands/registry'
import { saidName } from '../../drop/words'
import { useRun } from '../../factory'
import { factoryDoc } from '../../factory/engine/testkit'
import { advancePlayback } from '../../factory/stage'
import { BASIC, INSIDE, MORE, OUT, PLACE_SAYS, runSays } from '../../factory/words/leanLines'
import { createDocument } from '../../model/defaults'
import { kindName } from '../../model/shapeWords'
import { NOTE_WORDS, stickyNote } from '../../model/testing/documentNote'
import { flowReadout } from '../../sim/bar/readout'
import { advanceFlow, flowAtRest, useSim } from '../../sim/simStore'
import { docOf } from '../../sim/testkit'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import type { FactoryView } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { asWhereNoFolderCame, folderHasCome, placeLineFailed, placeLineStands } from '../chrome/leanStands'
import * as onStop from '../breakpoints/onStop'
import { leanGivesDocksBack } from '../factory/leanDocks'
import { registerFactoryView } from '../factory/slots'
import { HOVER_DELAY } from '../kit/Tooltip'
import { leanGivesSidePanelBack } from '../sidePanel/away'
import { startHearer, useSaid } from './hearer'
import { PLACE_FORMS } from './lineFit'
import { NOTHING_SAID } from './lineSays'
import { PLACES } from './places'
import { PlaceLine } from './PlaceLine'

/*
 * The simple UI's (UI-v2's) place line in a page without layout: what it says of the open place, the chip of a
 * diagram inside a shape with its way out, and at its right the classic UI's own scenario's picker and run's
 * chip (the 2D and 3D switch is the foot line's "3D"). The registry and the stores are the app's own.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
// The chips as they are, until a case says that they are to throw as they are drawn.
const given = vi.hoisted(() => ({ chipsThrow: false }))
vi.mock('./Chips', async (importOriginal) => {
  const [real, { createElement }] = [await importOriginal<typeof import('./Chips')>(), await import('react')]
  function Chips() {
    if (given.chipsThrow) throw new Error('A chip fell.')
    return createElement(real.Chips)
  }
  return { ...real, Chips }
})
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }
const line = () => page.host.querySelector<HTMLElement>('[data-testid="lean-place"]')!
const says = () => line().querySelector('.lean-place__says')?.textContent
/** The class of the line's first part of its own. */
const leads = () => [...line().firstElementChild!.children].find((part) => part.className.startsWith('lean-'))?.className
const inside = () => line().querySelector('.lean-place__inside')
const press = (on: Element) => act(() => void on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const draw = () => act(() => page.root.render(<PlaceLine />))

beforeEach(() => {
  resetApp()
  registerAllCommands()
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, viewMode: '2d' })
  page = placeInPage()
})

afterEach(() => {
  takeOutOfPage(page)
  // No later case of this file meets the simple UI: the classic UI is in use and the room's holders are empty.
  startShell(null)
  asWhereNoFolderCame()
  leanGivesSidePanelBack()
  leanGivesDocksBack()
  for (const one of useUI.getState().toasts) useUI.getState().dismissToast(one.id)
  useSaid.setState({ said: NOTHING_SAID, open: false, delivered: 0 })
})

describe('the place line of the simple UI', () => {
  it('says of each of the seven places what it is for, to the letter, the same on a drawing that holds nothing as on one with shapes: Build’s has no count, and no place says a need', () => {
    for (const doc of [sampleDocument(), createDocument('Nothing yet')]) {
      act(() => useDoc.setState({ doc }))
      draw()
      for (const { view } of PLACES) {
        act(() => useUI.setState({ factoryView: view }))
        expect(says(), view).toBe(PLACE_SAYS[view])
        expect(says(), view).not.toMatch(/\d|nothing|no shapes|needs|yet/i)
      }
    }
  })

  /* Of a run: what the rows of Build, of Story and of Phases share. */
  const PLAY = 'run.toggle'
  const run = (id: string) => act(() => void runCommand(id))
  const part = (name: string) => line().querySelector(`.lean-place__says > .lean-place__${name}`)?.textContent
  const counts = () => line().querySelector('.lean-place__counts')?.textContent ?? null
  /** A run in hand, paused on the first of its steps: played, then stepped once by hand. */
  const pausedOnTheFirstStep = () => {
    run(PLAY)
    run(PLAY)
    run('run.stepForward')
  }

  /** Four shapes in a line: one piece of work goes through them in three steps. */
  const lineOfThreeSteps = () =>
    factoryDoc(
      [{ id: 'a', role: 'source', by: 'system', makes: 'request' }, ...['b', 'c', 'd'].map((id) => ({ id, by: 'agent' as const, takes: 60 }))],
      [
        { id: 'ab', from: 'a', to: 'b' },
        { id: 'bc', from: 'b', to: 'c' },
        { id: 'cd', from: 'c', to: 'd' },
      ],
    )

  /** The places beside Build that say how a run stands, by their tabs' names: Phases with what the key of “Play” does next, Story the state alone. */
  const SAY_A_RUN = [
    { view: 'story', name: 'Story', namesKey: false, tells: 'the state alone while the registry holds the key of “Play”', playing: ': playing.', paused: ': paused.', atEnd: ': at the end.' },
    { view: 'phases', name: 'Phases', namesKey: true, tells: 'each with what the key of “Play” does next', playing: ': playing. Space pauses.', paused: ': paused. Space continues.', atEnd: ': at the end. Space plays it again.' },
  ] as const
  /** The places where a run goes by the clock, by their tabs' names: each says how a run in hand stands with what the key of “Play” does next. */
  const BY_THE_CLOCK = [
    { view: 'observe', name: 'Observe' },
    { view: 'simulate', name: 'Simulate' },
    { view: 'bottleneck', name: 'Bottleneck' },
  ] as const
  const open = (view: FactoryView) => act(() => useUI.setState({ factoryView: view }))

  describe('in Build, of a run', () => {
    beforeEach(() => {
      act(() => useDoc.setState({ doc: lineOfThreeSteps() }))
      draw()
    })

    it('says how the run stands, in the sentence’s two parts, the name of the place and what gives way: playing while it plays, paused after a pause, at the end on the last step, each with what the key of “Play” does next; and what Build is for before the first Play and after “Back to the start”', () => {
      const key = shortcutLabel(PLAY)
      expect([key, says()]).toEqual(['Space', PLACE_SAYS.build])
      run(PLAY)
      expect([part('name'), part('what'), says()]).toEqual(['Build', ': playing. Space pauses.', runSays('Build', 'playing', key)])
      pausedOnTheFirstStep()
      const { beat, beats } = useRun.getState()
      expect([beat, beats]).toEqual([0, 3])
      expect([part('name'), part('what'), says()]).toEqual(['Build', ': paused. Space continues.', runSays('Build', 'paused', key)])
      for (let step = beat; step < beats - 1; step++) run('run.stepForward')
      expect([part('name'), part('what'), says()]).toEqual(['Build', ': at the end. Space plays it again.', runSays('Build', 'atEnd', key)])
      run('run.restart')
      expect([useRun.getState().run !== null, says()]).toEqual([true, PLACE_SAYS.build])
    })

    it('says what Build is for of a run that nobody played, stepped or stopped, wherever a view left its playhead; the same playhead says paused once the run is in hand', () => {
      run(PLAY)
      run('run.restart')
      // As a view leaves it that reads a run from a moment of its own as it opens.
      act(() => useRun.setState({ beat: 0 }))
      expect([useRun.getState().playing, useRun.getState().beats > 1, says()]).toEqual([false, true, PLACE_SAYS.build])
      act(() => useRun.setState({ playing: true }))
      act(() => useRun.setState({ playing: false, beat: 0 }))
      expect(says()).toBe('Build: paused. Space continues.')
    })

    it('says what Build is for with the playhead dragged back to the start, while a stop at a breakpoint is said beside it, and while the run is worked out or out of date and nothing plays; and playing, whatever the run’s state, while it plays', () => {
      pausedOnTheFirstStep()
      expect(says()).toBe('Build: paused. Space continues.')
      act(() => useRun.setState({ beat: -1 }))
      expect(says(), 'at the start').toBe(PLACE_SAYS.build)
      act(() => useRun.setState({ beat: 0 }))
      const stop = vi.spyOn(onStop, 'stopSaysNow').mockReturnValue('The work stopped at Agent.')
      act(() => useRun.setState({ speed: useRun.getState().speed }))
      expect(says(), 'a stop is said').toBe(PLACE_SAYS.build)
      stop.mockRestore()
      for (const status of ['working', 'old'] as const) {
        act(() => useRun.setState({ status }))
        expect(says(), status).toBe(PLACE_SAYS.build)
        act(() => useRun.setState({ playing: true }))
        expect(says(), `${status}, playing`).toBe('Build: playing. Space pauses.')
        act(() => useRun.setState({ playing: false, beat: 0 }))
      }
      act(() => useRun.setState({ status: 'ready' }))
      expect(says()).toBe('Build: paused. Space continues.')
    })

    it('leaves the second sentence out where the registry has no key for the command of “Play”: the state alone', () => {
      pausedOnTheFirstStep()
      const play = getCommand(PLAY)!
      act(() => {
        unregisterCommands([PLAY])
        registerCommands([{ ...play, keys: [] }])
      })
      expect([shortcutLabel(PLAY), says()]).toEqual([undefined, 'Build: paused.'])
    })

    it('follows the sentence of a run with the counts of the drawing, and with the name and the kind of one pressed shape, as it follows what Build is for', () => {
      pausedOnTheFirstStep()
      expect([says(), counts()]).toEqual(['Build: paused. Space continues.', '4 shapes, 3 connectors.'])
      const pressed = useDoc.getState().doc.nodes.a
      act(() => useUI.getState().select({ nodeIds: ['a'], edgeIds: [] }))
      expect([says(), counts()]).toEqual(['Build: paused. Space continues.', `${[saidName(pressed.label, ''), kindName(pressed)].join(', ')}.`])
    })

    it('names a pressed sticky note that is a small document by its words', () => {
      const note = { ...stickyNote(useDoc.getState().doc.nodes.a.layerId), id: 'note' }
      act(() => useDoc.setState((state) => ({ doc: { ...state.doc, nodes: { ...state.doc.nodes, note } } })))
      act(() => useUI.getState().select({ nodeIds: ['note'], edgeIds: [] }))
      expect(counts()).toBe(`${[saidName(NOTE_WORDS, ''), kindName(note)].join(', ')}.`)
    })

    it('says of Movie, and of Basic, what each says with no run, to the letter, while a run plays and after it was paused', () => {
      const others = PLACES.map((place) => place.view).filter((view) => view !== 'build' && [...SAY_A_RUN, ...BY_THE_CLOCK].every((place) => place.view !== view))
      expect(others).toEqual(['movie'])
      run(PLAY)
      for (const playing of [true, false]) {
        for (const view of others) {
          act(() => useUI.setState({ factoryView: view }))
          act(() => useRun.setState({ playing, beat: 0 }))
          expect(says(), `${view}, ${playing ? 'playing' : 'paused'}`).toBe(PLACE_SAYS[view])
        }
        act(() => useUI.setState({ appMode: 'basic' }))
        expect(says(), 'Basic').toBeUndefined()
        act(() => useUI.setState({ appMode: 'factory', factoryView: 'build' }))
      }
      expect(says()).toBe('Build: paused. Space continues.')
    })
  })

  describe('in Story and in Phases, of a run', () => {
    beforeEach(() => {
      act(() => useDoc.setState({ doc: lineOfThreeSteps() }))
      draw()
    })

    it.each(SAY_A_RUN)('says in $name how the run stands, in the sentence’s two parts, the name of the place and what gives way: playing while it plays, paused after a pause, at the end on the last step, $tells; and what $name is for before the first Play and after “Back to the start”', ({ view, name, namesKey, playing, paused, atEnd }) => {
      const key = shortcutLabel(PLAY)
      const said = namesKey ? key : undefined
      open(view)
      expect([key, says()]).toEqual(['Space', PLACE_SAYS[view]])
      run(PLAY)
      expect([part('name'), part('what'), says()]).toEqual([name, playing, runSays(name, 'playing', said)])
      pausedOnTheFirstStep()
      const { beat, beats } = useRun.getState()
      expect([beat, beats]).toEqual([0, 3])
      expect([part('name'), part('what'), says()]).toEqual([name, paused, runSays(name, 'paused', said)])
      for (let step = beat; step < beats - 1; step++) run('run.stepForward')
      expect([part('name'), part('what'), says()]).toEqual([name, atEnd, runSays(name, 'atEnd', said)])
      run('run.restart')
      expect([useRun.getState().run !== null, says()]).toEqual([true, PLACE_SAYS[view]])
    })

    it.each(SAY_A_RUN)('says in $name what $name is for of a run that nobody played, stepped or stopped, with the playhead off the start; with the playhead at the start; while a stop at a breakpoint is said beside it; and while the run is worked out or out of date and nothing plays', ({ view, name, playing, paused }) => {
      open(view)
      run(PLAY)
      run('run.restart')
      // As a press on the run bar's scrubber leaves it: off the start, and no command of the run ran.
      act(() => useRun.setState({ beat: 0 }))
      expect([useRun.getState().playing, useRun.getState().beats > 1, says()], 'no run in hand').toEqual([false, true, PLACE_SAYS[view]])
      pausedOnTheFirstStep()
      expect(says()).toBe(`${name}${paused}`)
      act(() => useRun.setState({ beat: -1 }))
      expect(says(), 'at the start').toBe(PLACE_SAYS[view])
      act(() => useRun.setState({ beat: 0 }))
      const stop = vi.spyOn(onStop, 'stopSaysNow').mockReturnValue('The work stopped at Agent.')
      act(() => useRun.setState({ speed: useRun.getState().speed }))
      expect(says(), 'a stop is said').toBe(PLACE_SAYS[view])
      stop.mockRestore()
      for (const status of ['working', 'old'] as const) {
        act(() => useRun.setState({ status }))
        expect(says(), status).toBe(PLACE_SAYS[view])
        act(() => useRun.setState({ playing: true }))
        expect(says(), `${status}, playing`).toBe(`${name}${playing}`)
        act(() => useRun.setState({ playing: false, beat: 0 }))
      }
      act(() => useRun.setState({ status: 'ready' }))
      expect(says()).toBe(`${name}${paused}`)
    })

    it.each(SAY_A_RUN)('says in $name the state alone where the registry has no key for the command of “Play”', ({ view, name }) => {
      open(view)
      pausedOnTheFirstStep()
      const play = getCommand(PLAY)!
      act(() => {
        unregisterCommands([PLAY])
        registerCommands([{ ...play, keys: [] }])
      })
      expect([shortcutLabel(PLAY), says()]).toEqual([undefined, `${name}: paused.`])
    })

    it('says paused in Story and in Phases, each under its own name, of a run that was paused in Build, and paused in Build again', () => {
      pausedOnTheFirstStep()
      expect(says()).toBe('Build: paused. Space continues.')
      for (const { view, name, paused } of SAY_A_RUN) {
        open(view)
        expect([useRun.getState().playing, useRun.getState().beat, says()], view).toEqual([false, 0, `${name}${paused}`])
      }
      open('build')
      expect(says()).toBe('Build: paused. Space continues.')
    })
  })

  describe('in Observe, Simulate and Bottleneck, of a run that goes by the clock', () => {
    /** The end of the run on the stage, in seconds. */
    const end = () => useRun.getState().run!.ended
    /** Puts the playhead somewhere as the run bar's scrubber does, and a view as it opens: no command of the run runs. */
    const seek = (time: number) => act(() => useRun.getState().seek(time))
    /** A run in hand, paused halfway: played, paused, and the playhead put halfway. */
    const pausedHalfway = () => {
      run(PLAY)
      run(PLAY)
      seek(end() / 2)
    }
    /** The computer's answer to whether less motion is asked, with whoever hears it turn while the page is open. */
    const computer = { lessMotion: false, hears: new Set<() => void>() }
    const asksLessMotion = (asked: boolean) =>
      act(() => {
        computer.lessMotion = asked
        for (const heard of computer.hears) heard()
      })

    beforeEach(() => {
      computer.lessMotion = false
      vi.stubGlobal('matchMedia', (query: string) => ({
        get matches() {
          return computer.lessMotion && query.includes('prefers-reduced-motion')
        },
        media: query,
        addEventListener: (_: string, heard: () => void) => computer.hears.add(heard),
        removeEventListener: (_: string, heard: () => void) => computer.hears.delete(heard),
      }))
      act(() => useDoc.setState({ doc: lineOfThreeSteps() }))
      draw()
    })

    afterEach(() => {
      vi.unstubAllGlobals()
      computer.hears.clear()
    })

    it.each(BY_THE_CLOCK)('says in $name how the run stands, in the sentence’s two parts, the name of the place and what gives way: playing while it plays, paused with the playhead between the start and the end of the run, at the end with the playhead at the end of the run, each with what the key of “Play” does next; and what $name is for as it opens with nobody having played, wherever the playhead is, and after “Back to the start”', ({ view, name }) => {
      const key = shortcutLabel(PLAY)
      open(view)
      // A run on the stage that nobody has in hand, as a view leaves it that works one out as it opens.
      run(PLAY)
      run('run.restart')
      expect([key, useRun.getState().motion, says()]).toEqual(['Space', 'time', PLACE_SAYS[view]])
      // Observe reads a finished run from its end and Bottleneck goes to the worst moment: neither has paused anything.
      for (const time of [end(), end() / 2]) {
        seek(time)
        expect([useRun.getState().time, says()], 'nobody played').toEqual([time, PLACE_SAYS[view]])
      }
      run(PLAY)
      expect([part('name'), part('what'), says()]).toEqual([name, ': playing. Space pauses.', runSays(name, 'playing', key)])
      run(PLAY)
      expect([useRun.getState().time, part('name'), part('what'), says()]).toEqual([end() / 2, name, ': paused. Space continues.', runSays(name, 'paused', key)])
      seek(end())
      expect([part('name'), part('what'), says()]).toEqual([name, ': at the end. Space plays it again.', runSays(name, 'atEnd', key)])
      run('run.restart')
      expect([useRun.getState().run !== null, says()]).toEqual([true, PLACE_SAYS[view]])
    })

    it.each(BY_THE_CLOCK)('says in $name what $name is for with the playhead at the start, which is the first half second of the run; while a stop at a breakpoint is said beside it; and while the run is worked out or out of date and nothing plays; and playing, whatever the run’s state, while it plays', ({ view, name }) => {
      open(view)
      pausedHalfway()
      expect(says()).toBe(`${name}: paused. Space continues.`)
      for (const time of [0, 0.4]) {
        seek(time)
        expect([useRun.getState().time, says()], 'at the start').toEqual([time, PLACE_SAYS[view]])
      }
      seek(end() / 2)
      const stop = vi.spyOn(onStop, 'stopSaysNow').mockReturnValue('The work stopped at Agent.')
      act(() => useRun.setState({ speed: useRun.getState().speed }))
      expect(says(), 'a stop is said').toBe(PLACE_SAYS[view])
      stop.mockRestore()
      for (const status of ['working', 'old'] as const) {
        act(() => useRun.setState({ status }))
        expect(says(), status).toBe(PLACE_SAYS[view])
        act(() => useRun.setState({ playing: true }))
        expect(says(), `${status}, playing`).toBe(`${name}: playing. Space pauses.`)
        act(() => useRun.setState({ playing: false }))
      }
      act(() => useRun.setState({ status: 'ready' }))
      expect(says()).toBe(`${name}: paused. Space continues.`)
    })

    it.each(BY_THE_CLOCK)('says in $name the state alone where the registry has no key for the command of “Play”', ({ view, name }) => {
      open(view)
      pausedHalfway()
      const play = getCommand(PLAY)!
      act(() => {
        unregisterCommands([PLAY])
        registerCommands([{ ...play, keys: [] }])
      })
      expect([shortcutLabel(PLAY), says()]).toEqual([undefined, `${name}: paused.`])
    })

    it.each(BY_THE_CLOCK)('says in $name the state alone, paused, at the end and playing, where the computer asks for less motion, for nothing plays by itself there, while the registry holds the key of “Play”; and names the key again once the setting is given back', ({ view, name }) => {
      open(view)
      pausedHalfway()
      expect([shortcutLabel(PLAY), says()]).toEqual(['Space', `${name}: paused. Space continues.`])
      asksLessMotion(true)
      expect([shortcutLabel(PLAY), says()]).toEqual(['Space', `${name}: paused.`])
      seek(end())
      expect(says()).toBe(`${name}: at the end.`)
      act(() => useRun.setState({ playing: true }))
      expect(says()).toBe(`${name}: playing.`)
      act(() => useRun.setState({ playing: false }))
      asksLessMotion(false)
      expect([shortcutLabel(PLAY), says()]).toEqual(['Space', `${name}: at the end. Space plays it again.`])
    })

    it('names the key of “Play” in Build and in Phases where the computer asks for less motion: a run that goes by steps plays there', () => {
      pausedOnTheFirstStep()
      asksLessMotion(true)
      expect([useRun.getState().motion, says()]).toEqual(['beats', 'Build: paused. Space continues.'])
      open('phases')
      expect([useRun.getState().motion, says()]).toEqual(['beats', 'Phases: paused. Space continues.'])
    })

    /** The line inside a counter of its draws, with what the sentence said at each. */
    const drawnWithACount = () => {
      const said: Array<string | undefined> = []
      act(() =>
        page.root.render(
          <Profiler id="line" onRender={() => said.push(says())}>
            <PlaceLine />
          </Profiler>,
        ),
      )
      return said
    }

    it('is drawn no second time while the clock runs and the answer stands', () => {
      const said = drawnWithACount()
      open('observe')
      run(PLAY)
      let published = 0
      const heard = useRun.subscribe((now, before) => {
        if (now.time !== before.time) published++
      })
      const before = said.length
      act(() => {
        for (let frame = 0; published < 8 && frame < 6000; frame++) advancePlayback(1 / 60, true)
      })
      heard()
      expect([published >= 8, useRun.getState().playing, said.length - before, says()]).toEqual([true, true, 0, 'Observe: playing. Space pauses.'])
    })

    it('never draws paused between playing and at the end as a run plays out: the store says that nothing plays before it publishes the playhead of that frame', () => {
      const said = drawnWithACount()
      open('observe')
      run(PLAY)
      const from = said.length - 1
      let frames = 0
      for (; useRun.getState().playing && frames < 6000; frames++) act(() => advancePlayback(1 / 60, true))
      expect([useRun.getState().playing, useRun.getState().time >= end()], `played out after ${frames} frames`).toEqual([false, true])
      expect([...new Set(said.slice(from))]).toEqual(['Observe: playing. Space pauses.', 'Observe: at the end. Space plays it again.'])
    })
  })

  describe('in Basic, of the data flow', () => {
    const PLAY = 'flow.toggle'
    const STOP = 'flow.stop'
    const run = (id: string) => act(() => void runCommand(id))
    const part = (name: string) => line().querySelector(`.lean-place__says > .lean-place__${name}`)?.textContent
    const counts = () => line().querySelector('.lean-place__counts')?.textContent ?? null
    const stats = () => useSim.getState().stats
    /** What the flow bar says now. */
    const bar = () => flowReadout(useSim.getState().playing, stats())
    /** Steps the flow, a frame at a time, until its store says the fact: a count of what moved, never a time. */
    const until = (fact: () => boolean) =>
      act(() => {
        for (let frame = 0; !fact() && frame < 6000; frame++) advanceFlow(1 / 60)
      })
    /** A flow that was played and paused once a packet was on its way. */
    const pausedWithAPacketOnItsWay = () => {
      run(PLAY)
      until(() => stats().inFlight > 0)
      run(PLAY)
    }
    /** Tells whoever hears a stop to ask again, as a store does that changes. */
    const stopMayHaveChanged = () => act(() => useSim.setState({ liveFeedOpen: useSim.getState().liveFeedOpen }))

    beforeEach(() => {
      // Client, Route, Database in a line: the client sends four packets a second.
      const flowing = docOf(
        [
          { id: 'a', x: 0, label: 'Client', sim: { rate: 4 } },
          { id: 'b', x: 240, label: 'Route' },
          { id: 'c', x: 480, label: 'Database' },
        ],
        [
          { id: 'ab', source: 'a', target: 'b' },
          { id: 'bc', source: 'b', target: 'c' },
        ],
      )
      act(() => {
        useUI.setState({ appMode: 'basic' })
        useDoc.getState().setDocument(flowing)
        useSim.getState().stop()
      })
      draw()
    })

    afterEach(() => act(() => useSim.getState().stop()))

    it('says how the data flow stands, in the sentence’s two parts, the name of Basic and what gives way: playing from Play on, paused after a pause with a packet on its way, each with what the key of “Play data flow” does next; and no sentence before the first Play and after “Stop and reset data flow”, where the counts lead the line', () => {
      const key = shortcutLabel(PLAY)
      expect([key, says(), leads()]).toEqual(['Space', undefined, 'lean-place__counts'])
      run(PLAY)
      expect([part('name'), part('what'), says()]).toEqual(['Basic', ': playing. Space pauses.', runSays(BASIC, 'playing', key)])
      until(() => stats().inFlight > 0)
      expect(says()).toBe(runSays(BASIC, 'playing', key))
      run(PLAY)
      expect(bar(), 'the flow bar').toMatch(/^Paused with \d+ on the way/)
      expect([part('name'), part('what'), says()]).toEqual(['Basic', ': paused. Space continues.', runSays(BASIC, 'paused', key)])
      run(PLAY)
      expect(says()).toBe(runSays(BASIC, 'playing', key))
      run(STOP)
      expect([useSim.getState().playing, flowAtRest(), says(), leads()]).toEqual([false, true, undefined, 'lean-place__counts'])
    })

    it('says no sentence wherever the flow bar does not say paused: after a pause that came before anything was sent; of a packet that a burst sent while nothing played, and once it was delivered; and after a pause with every packet delivered', () => {
      run(PLAY)
      run(PLAY)
      expect([bar(), says()], 'paused before anything was sent').toEqual([null, undefined])
      run('flow.burst')
      expect([bar(), says()], 'a burst on a flow that nobody played').toEqual(['1 moving, 0 delivered, 0.0 per second', undefined])
      until(() => stats().delivered > 0 && stats().inFlight === 0)
      expect([bar(), says()], 'the burst was delivered').toEqual(['1 delivered', undefined])
      run(STOP)
      pausedWithAPacketOnItsWay()
      expect(says()).toBe('Basic: paused. Space continues.')
      // As the store publishes a flow whose every packet arrived before the pause.
      act(() => useSim.setState({ stats: { ...stats(), inFlight: 0, delivered: stats().emitted } }))
      expect([bar(), says()], 'paused with every packet delivered').toEqual([`${stats().emitted} delivered`, undefined])
    })

    it('says no sentence while a stop at a breakpoint is said beside it, and paused again once the stop is no longer said', () => {
      pausedWithAPacketOnItsWay()
      expect(says()).toBe('Basic: paused. Space continues.')
      const stop = vi.spyOn(onStop, 'stopSaysNow').mockReturnValue('Paused at Route: a packet arrived.')
      stopMayHaveChanged()
      expect(says(), 'a stop is said').toBeUndefined()
      stop.mockRestore()
      stopMayHaveChanged()
      expect(says()).toBe('Basic: paused. Space continues.')
    })

    it('leaves the second sentence out where the registry has no key for the command of “Play data flow”: the state alone', () => {
      pausedWithAPacketOnItsWay()
      const play = getCommand(PLAY)!
      act(() => {
        unregisterCommands([PLAY])
        registerCommands([{ ...play, keys: [] }])
      })
      expect([shortcutLabel(PLAY), says()]).toEqual([undefined, 'Basic: paused.'])
      run(PLAY)
      expect(says()).toBe('Basic: playing.')
    })

    it('follows the sentence of the data flow with the counts of the drawing, and with the name and the kind of one pressed shape', () => {
      pausedWithAPacketOnItsWay()
      expect([says(), counts()]).toEqual(['Basic: paused. Space continues.', '3 shapes, 2 connectors.'])
      const pressed = useDoc.getState().doc.nodes.a
      act(() => useUI.getState().select({ nodeIds: ['a'], edgeIds: [] }))
      expect([says(), counts()]).toEqual(['Basic: paused. Space continues.', `${[saidName(pressed.label, ''), kindName(pressed)].join(', ')}.`])
    })

    it('says nothing of the data flow in Build: a flow that played as Basic was left is paused there, Build says what Build is for, and back in Basic the sentence says paused', () => {
      run(PLAY)
      until(() => stats().inFlight > 0)
      act(() => useUI.setState({ appMode: 'factory', factoryView: 'build' }))
      expect([useSim.getState().playing, stats().inFlight > 0, says()]).toEqual([false, true, PLACE_SAYS.build])
      act(() => useUI.setState({ appMode: 'basic' }))
      expect(says()).toBe('Basic: paused. Space continues.')
    })

    it('is drawn no second time while the counters of the flow turn and the answer stands', () => {
      let drawn = 0
      act(() =>
        page.root.render(
          <Profiler id="line" onRender={() => drawn++}>
            <PlaceLine />
          </Profiler>,
        ),
      )
      run(PLAY)
      until(() => stats().inFlight > 0)
      let turned = 0
      const heard = useSim.subscribe((now, before) => {
        if (now.stats !== before.stats) turned++
      })
      const before = drawn
      until(() => turned >= 8)
      heard()
      expect([turned >= 8, drawn - before, says()]).toEqual([true, 0, 'Basic: playing. Space pauses.'])
    })
  })

  it('lays the place’s sentence as its two parts, the place’s name and what the place is for, which together are the sentence to the letter; a rest of the pointer says nothing while no part is cut, and the sentence whole where one is', () => {
    draw()
    const part = (name: string) => line().querySelector(`.lean-place__says > .lean-place__${name}`)?.textContent
    expect([part('name'), part('what'), says()]).toEqual(['Build', PLACE_SAYS.build.slice('Build'.length), PLACE_SAYS.build])
    vi.useFakeTimers()
    const width = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth')
    const atRest = (): string => {
      const sentence = line().querySelector('.lean-place__says')!
      const pointer = (kind: string) => {
        const event = new MouseEvent(kind, { bubbles: true })
        Object.defineProperty(event, 'pointerType', { value: 'mouse' })
        act(() => void sentence.dispatchEvent(event))
      }
      pointer('pointerover')
      act(() => void vi.advanceTimersByTime(HOVER_DELAY))
      const said = document.querySelector('.k-tooltip')?.textContent ?? ''
      pointer('pointerout')
      act(() => void vi.advanceTimersByTime(HOVER_DELAY))
      return said
    }
    try {
      expect(atRest()).toBe('')
      // A page without layout cuts nothing: from here every part is wider than its box.
      Object.defineProperty(Element.prototype, 'scrollWidth', { configurable: true, get: () => 1 })
      expect(atRest()).toBe(PLACE_SAYS.build)
    } finally {
      if (width) Object.defineProperty(Element.prototype, 'scrollWidth', width)
      vi.useRealTimers()
    }
  })

  it('says “Inside” and the name of the shape whose diagram is open, with “Out”, which runs “Back to the diagram above”; of a shape with no name it says the open diagram’s own name, the word once; and nothing of it on the whole drawing', () => {
    draw()
    expect(inside()).toBeNull()
    const title = getCommand('diagram.close')?.title
    const ran: string[] = []
    // The way out by its own title; what it does to the stage is the command's, held where it is defined.
    registerCommands([{ id: 'diagram.close', title: title ?? '', group: 'View', run: () => void ran.push('diagram.close') }])
    act(() => {
      useDoc.getState().createSubDiagram('a')
      useDoc.getState().enterDiagram('a')
    })
    expect(inside()?.querySelector('.lean-place__where')?.textContent).toBe(`${INSIDE} Client`)
    const out = inside()!.querySelector('button')!
    expect([out.textContent, out.getAttribute('data-command'), title]).toEqual([OUT, 'diagram.close', 'Back to the diagram above'])
    press(out)
    expect(ran).toEqual(['diagram.close'])
    act(() => void useDoc.getState().exitDiagram())
    expect(inside()).toBeNull()
    // A shape that has no name: its diagram is called "Inside this shape" by the app, and the chip says that, the word once.
    act(() => {
      useDoc.getState().updateNode('b', { label: '' })
      useDoc.getState().createSubDiagram('b')
      useDoc.getState().enterDiagram('b')
    })
    expect(inside()?.querySelector('.lean-place__where')?.textContent).toBe(`${INSIDE} this shape`)
  })

  it('holds at its right the classic UI’s scenario’s picker in every place of AI factory but Build, where the scenario is a row of “More”; no word of a kind of drawing; and the run’s chip; no 2D and 3D switch (it is the foot line’s “3D”), no tab and no arrow of the classic row', () => {
    draw()
    const marked = () => line().querySelector('[data-testid="factory-rest-chip"]')?.textContent ?? null
    const picker = () => line().querySelector('[data-testid="scenario-picker"]')
    expect(picker()).toBeNull()
    for (const { view } of PLACES.filter((place) => place.view !== 'build')) {
      act(() => useUI.setState({ factoryView: view }))
      expect(picker(), view).not.toBeNull()
    }
    act(() => useUI.setState({ factoryView: 'build' }))
    expect(picker()).toBeNull()
    expect(marked()).toBeNull()
    expect(line().querySelector('[data-testid="run-chip"]')).not.toBeNull()
    // The 2D and 3D switch has left the line: "3D" is one button of the foot line (./FootLine.test.tsx).
    expect(line().querySelectorAll('[role="radio"]').length).toBe(0)
    expect(line().querySelectorAll('[role="tab"], .visited-arrows, [data-testid="factory-strip"]').length).toBe(0)
  })

  it('says no "Nothing to run yet" at its right over two shapes that stay out of a run once a connector that carries data joins them: “Play” is live there', () => {
    const chipSays = () => line().querySelector('[data-testid="run-chip-headline"]')?.textContent ?? null
    draw()
    act(() => useDoc.getState().setDocument(docOf([{ id: 'kiln', concept: 'threat-process' }, { id: 'shelf', x: 240, concept: 'threat-data-store' }])))
    expect(chipSays()).toBe('Nothing to run yet')
    act(() => void useDoc.getState().addEdge({ source: 'kiln', target: 'shelf' }))
    expect(chipSays()).toBeNull()
  })

  it('says in Basic the drawing’s counts and no sentence, no name of Basic and no empty part before the counts for a screen reader to meet; and holds nothing of the classic row at its right: no picker, no run’s chip, no 2D and 3D switch', () => {
    act(() => useUI.setState({ appMode: 'basic' }))
    draw()
    expect(says()).toBeUndefined()
    expect([...line().firstElementChild!.children].map((part) => part.className).filter((name) => name.startsWith('lean-'))).toEqual(['lean-place__counts', 'lean-place__end'])
    expect([line().textContent?.startsWith('4 shapes, 2 connectors.'), line().textContent?.includes(BASIC)]).toEqual([true, false])
    // What speaks by itself in the line is the app’s voice alone, which holds no word until the app says one.
    expect([...line().querySelectorAll<HTMLElement>('[aria-live], [role="status"], [role="alert"]')].map((part) => [part.dataset.testid, part.textContent])).toEqual([['lean-said-status', ''], ['lean-said-alert', '']])
    expect([...line().querySelectorAll('[role="radio"]')].map((side) => side.textContent)).toEqual([])
    expect(line().querySelectorAll('[data-testid="scenario-picker"], [data-testid="run-chip"], [role="tab"]').length).toBe(0)
  })

  it('leaves “Choose a scenario” and “Rename the scenario” able to run with the simple UI in use and the place line drawn, and the rename’s field stands in the picker’s place, in a place whose line keeps the picker (a guard)', () => {
    startShell('lean')
    act(() => useUI.setState({ factoryView: 'observe' }))
    draw()
    act(() => void runCommand('scenario.new'))
    expect([isEnabled(getCommand('scenario.pick')!), isEnabled(getCommand('scenario.rename')!)]).toEqual([true, true])
    act(() => void runCommand('scenario.rename'))
    expect(line().querySelector('[data-testid="scenario-picker"] input')).not.toBeNull()
  })

  it('lays its parts inside one fitted row, in their order: the sentence with its counts, the chip of a diagram inside, the chips, the classic UI’s three, then the app’s voice (what was last said, “Said earlier”), and the line’s end, which never gives way; nothing of the voice until something was said; and as it mounts it says that it stands', () => {
    startShell('lean')
    startHearer()
    folderHasCome()
    placeLineFailed()
    expect(placeLineStands()).toBe(false)
    draw()
    expect(placeLineStands()).toBe(true)
    const row = line().firstElementChild!
    const parts = () => [...row.children].map((part) => part.className.split(' ').find((name) => name.startsWith('lean-')) ?? part.className)
    expect([line().children.length, row.className, PLACE_FORMS.includes(line().getAttribute('data-form') as (typeof PLACE_FORMS)[number])]).toEqual([1, 'lean-place__row', true])
    expect(parts()).toEqual(['lean-place__says', 'lean-place__counts', 'lean-place__run', 'chrome-sr-only', 'chrome-sr-only', 'lean-place__end'])
    act(() => {
      useDoc.getState().createSubDiagram('a')
      useDoc.getState().enterDiagram('a')
      // One of two shapes shown alone on this page: the chip of what is not shown.
      const [shown] = ['Shown', 'Not shown'].map((label) => useDoc.getState().addNode({ layerId: useDoc.getState().doc.layers[0].id, label }))
      useUI.getState().showOnly([shown])
    })
    act(() => useUI.getState().toast('Copied.'))
    expect(parts()).toEqual(['lean-place__says', 'lean-place__counts', 'lean-place__inside', 'lean-chip', 'lean-place__run', 'lean-place__voice', 'chrome-sr-only', 'chrome-sr-only', 'lean-place__end'])
    expect([...row.querySelector('.lean-place__voice')!.children].map((part) => part.getAttribute('data-testid'))).toEqual(['lean-said', 'lean-said-earlier'])
    // The whole sentence is in the page, whatever the line has room for.
    expect(row.querySelector('.lean-said__words')?.textContent).toBe('Copied.')
  })

  it('ends in what never gives way, “More”, and in nothing before it; a chip that throws leaves it standing: in the place of what gives way stands its boundary’s own message, the line no longer speaks, and mounted anew it stands again', () => {
    startShell('lean')
    startHearer()
    folderHasCome()
    const takeBack = registerFactoryView('observe', { Dock: () => null })
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      draw()
      const row = line().firstElementChild!
      const end = () => row.querySelector('.lean-place__end')
      const ends = () => [...end()!.querySelectorAll('button')].map((button) => button.textContent)
      expect([ends(), row.lastElementChild === end()]).toEqual([[MORE], true])
      act(() => useUI.setState({ factoryView: 'observe' }))
      expect([ends(), row.lastElementChild === end(), placeLineStands()]).toEqual([[MORE], true, true])
      // The chips throw as the line is drawn for another place.
      given.chipsThrow = true
      act(() => useUI.setState({ factoryView: 'phases' }))
      expect([row.querySelector('.boundary-error strong')?.textContent, says(), placeLineStands()]).toEqual(['Place line stopped working', undefined, false])
      expect([ends(), row.lastElementChild === end()]).toEqual([[MORE], true])
      given.chipsThrow = false
      press(row.querySelector('.boundary-error button')!)
      expect([says(), placeLineStands(), ends()]).toEqual([PLACE_SAYS.phases, true, [MORE]])
    } finally {
      given.chipsThrow = false
      quiet.mockRestore()
      takeBack()
    }
  })

  it('follows Build’s sentence, and Basic’s, with the counts of the drawing in the status bar’s own words: its shapes and connectors with nothing selected, what is selected, the whole’s counts and never the figure of “show only”, and nothing on a drawing that holds no shape; no other place has them; and no 2D and 3D switch stands in the line', () => {
    draw()
    const counts = () => line().querySelector('.lean-place__counts')?.textContent ?? null
    expect([says(), counts()]).toEqual([PLACE_SAYS.build, '4 shapes, 2 connectors.'])
    act(() => useUI.getState().select({ nodeIds: ['a', 'b', 'c'], edgeIds: [] }))
    expect(counts()).toBe('3 shapes selected.')
    act(() => useUI.getState().select({ nodeIds: ['a'], edgeIds: ['ab'] }))
    expect(counts()).toBe('2 selected.')
    act(() => {
      useUI.getState().select({ nodeIds: [], edgeIds: [] })
      useUI.getState().showOnly(['a'])
    })
    expect(counts()).toBe('4 shapes, 2 connectors.')
    act(() => useUI.getState().showOnly(null))
    for (const { view } of PLACES.filter((place) => place.view !== 'build')) {
      act(() => useUI.setState({ factoryView: view }))
      expect(counts(), view).toBeNull()
    }
    act(() => useUI.setState({ appMode: 'basic' }))
    expect([says(), counts()]).toEqual([undefined, '4 shapes, 2 connectors.'])
    act(() => useDoc.setState({ doc: createDocument('Nothing yet') }))
    expect(counts()).toBeNull()
    act(() => useUI.setState({ appMode: 'factory', factoryView: 'build' }))
    expect([says(), counts()]).toEqual([PLACE_SAYS.build, null])
    expect(line().querySelectorAll('[role="radio"]').length).toBe(0)
  })

  it('with one shape pressed the line names it and its kind, by the house’s own words for both; a name of two lines is said on one; several things are counted as today', () => {
    draw()
    const place = () => line().querySelector('.lean-place__counts')
    const pressed = (nodeIds: string[], edgeIds: string[] = []) => {
      act(() => useUI.getState().select({ nodeIds, edgeIds }))
      return place()?.textContent ?? null
    }
    const shape = (id: string) => useDoc.getState().doc.nodes[id]
    const becomes = (id: string, patch: { concept?: string; label?: string }) => {
      act(() => useDoc.getState().updateNode(id, patch))
      return place()?.textContent ?? null
    }
    // The name as a sentence says a name (src/drop/words.ts), the kind as the card and Find say it (src/model/shapeWords.ts).
    expect(pressed(['b'])).toBe(`${saidName(shape('b').label, '')}, ${kindName(shape('b'))}.`)
    expect(pressed(['b'])).toBe('“Route”, Diamond.')
    expect(becomes('b', { concept: 'agent', label: 'Review\nagent' })).toBe('“Review agent”, AI agent.')
    // A shape that still carries the name of its kind says it once, and one with no name says its kind.
    expect([becomes('b', { label: 'AI agent' }), becomes('b', { label: 'ai  agent' }), becomes('b', { label: '' })]).toEqual(['“AI agent”.', '“ai agent”.', 'AI agent.'])
    // Several things, and a connector, are counted as before; with nothing pressed, the drawing.
    expect([pressed(['a', 'b']), pressed(['a'], ['ab']), pressed([], ['ab']), pressed([])]).toEqual(['2 shapes selected.', '2 selected.', '1 connector selected.', '4 shapes, 2 connectors.'])
    // In Basic as in Build; no other place has the words.
    act(() => useUI.setState({ appMode: 'basic' }))
    expect(pressed(['c'])).toBe('“Store”, Cylinder.')
    act(() => useUI.setState({ appMode: 'factory', factoryView: 'observe' }))
    expect(place()).toBeNull()
    act(() => useUI.setState({ factoryView: 'build' }))
    expect(place()?.textContent).toBe('“Store”, Cylinder.')
    // A screen reader hears a press from the stage's own region (../chrome/announce.ts), once: the line reads
    // nothing out by itself, and the same shape pressed again leaves its words as they are.
    expect(place()!.closest('[aria-live], [role="status"], [role="alert"], [role="log"]')).toBeNull()
    const changes = new MutationObserver(() => {})
    changes.observe(line(), { subtree: true, childList: true, characterData: true })
    expect(pressed(['c'])).toBe('“Store”, Cylinder.')
    expect(changes.takeRecords()).toEqual([])
    changes.disconnect()
  })
})
