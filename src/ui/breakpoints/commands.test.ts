// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { registerEveryCommand } from '../../commands/defs/everyCommand'
import { doc, press, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { FACTORY_ONLY } from '../../commands/interface'
import { commandHint, commandMeta, commandUnavailable } from '../../commands/meta'
import { listed } from '../../commands/palette/testkit'
import { allCommands, chordConflicts, getCommand, installHotkeys, isEnabled, runCommand, shortcutLabel } from '../../commands/registry'
import { useRun } from '../../factory'
import { factoryDoc, scenario } from '../../factory/engine/testkit'
import { BACK_HINT, BACK_TITLE, breakpointHint, breakpointTitle, CLEAR_ALL_TITLE, cleared, clearedAll, JUMP_SAYS, NEXT_TITLE, NO_WAY_BACK, NONE_AHEAD, NONE_SET, PUT_BACK_TITLE, putBack, shapeInSentence, SELECT_A_SHAPE, SET_ONE_FIRST, TAKES_NONE, tooMany, willNotStop } from '../../runDebug/words'
import { useDoc } from '../../store/docStore'
import { breakpointsNow, MOST_BREAKPOINTS, setBreakpoints, useRunDebug } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import { StageStatus } from '../chrome/StageStatus'
import { BACK_TO_BREAKPOINT, BREAKPOINT, CLEAR_ALL, TO_BREAKPOINT } from './ids'
import { installBreakStops } from './onStop'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * The three commands of a breakpoint (the brief's rule 8) on the real registry, with every command of the app
 * and of the five views beside them, on the commands' small document: a, b and c in a row, joined a to b and b
 * to c, and m on the layer above.
 */

const command = (id: string) => getCommand(id)!
const enabled = (id: string): boolean => isEnabled(command(id))
const set = (): string[] => [...breakpointsNow(doc())].sort()
/** The ids the list of commands answers with for these words, the first row first. */
const found = (typed: string): string[] => listed(allCommands(), typed).map((row) => row.command.id)
/** What “Clear all breakpoints” says of these many: with the key that puts them back, as the registry writes it. */
const clearedAllSaid = (count: number): string => clearedAll(count, shortcutLabel(CLEAR_ALL))

let uninstall: () => void

beforeAll(async () => {
  await registerEveryCommand()
  uninstall = installHotkeys(window)
}, 240_000)
afterAll(() => uninstall())

beforeEach(() => {
  resetApp()
  useRunDebug.setState({ kept: [], stopped: null, byStop: null, flowStopped: null })
})

describe('“Set a breakpoint”, on the selected shapes and on nothing else', () => {
  it('is greyed with nothing selected, and says what to do', () => {
    expect(command(BREAKPOINT).title).toBe('Set a breakpoint')
    expect(enabled(BREAKPOINT)).toBe(false)
    expect(commandUnavailable(BREAKPOINT)).toBe(SELECT_A_SHAPE)
    runCommand(BREAKPOINT)
    expect(set()).toEqual([])
  })

  it('sets one on the selected shape and is then called “Clear the breakpoint”, which clears it', () => {
    select(['b'])
    expect(command(BREAKPOINT).title).toBe('Set a breakpoint')
    runCommand(BREAKPOINT)
    expect(set()).toEqual(['b'])
    expect(command(BREAKPOINT).title).toBe('Clear the breakpoint')
    runCommand(BREAKPOINT)
    expect(set()).toEqual([])
    expect(command(BREAKPOINT).title).toBe('Set a breakpoint')
  })
  it('says under its title what a press will do: on a shape that has a breakpoint what clearing does, and what setting does again once it is cleared', () => {
    const twoLines = () => [command(BREAKPOINT).title, commandHint(BREAKPOINT)]
    select(['b'])
    expect(twoLines()).toEqual([breakpointTitle(1, false), breakpointHint(true)])
    runCommand(BREAKPOINT)
    expect(twoLines()).toEqual([breakpointTitle(1, true), breakpointHint(true, true)])
    // The row of the list of commands says the same two lines, as a person reads them.
    const row = listed(allCommands(), 'breakpoint').find((one) => one.command.id === BREAKPOINT)
    expect([row?.command.title, row?.hint]).toEqual(['Clear the breakpoint', 'The run no longer pauses when work arrives here'])
    runCommand(BREAKPOINT)
    expect(twoLines()).toEqual([breakpointTitle(1, false), breakpointHint(true)])
    // In Basic, in the data flow's words.
    ui().setAppMode('basic')
    runCommand(BREAKPOINT)
    expect(twoLines()).toEqual([breakpointTitle(1, true), 'The data flow no longer pauses when a packet arrives here'])
    // Of several selected shapes: it clears only where every one of them has one, and both lines say so.
    select(['a', 'b'])
    expect(twoLines()).toEqual([breakpointTitle(2, false), breakpointHint(false)])
    runCommand(BREAKPOINT)
    expect(twoLines()).toEqual([breakpointTitle(2, true), breakpointHint(false, true)])
  })

  it('says nothing on the page when it sets one, of one shape or of several (the mark says it), and says that one was cleared', () => {
    select(['b'])
    runCommand(BREAKPOINT)
    expect(toasts()).toEqual([])
    runCommand(BREAKPOINT)
    expect(toasts()).toContain(cleared(1))
    runCommand(BREAKPOINT)
    select(['a', 'b', 'c'])
    runCommand(BREAKPOINT)
    expect(set()).toEqual(['a', 'b', 'c'])
    expect(toasts().filter((said) => said !== cleared(1))).toEqual([])
  })

  it('a set by the key is heard from the stage’s status line, after the selection’s sentence: “…, selected, breakpoint set”; the clearing has its message', () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    vi.useFakeTimers()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const heard = (): string => (host.querySelector('[data-testid="stage-status"]')?.textContent ?? '').trim()
    const settled = (): void => act(() => void vi.advanceTimersByTime(400))
    try {
      act(() => root.render(createElement(StageStatus)))
      act(() => select(['b']))
      settled()
      expect(heard()).toMatch(/, selected$/)
      act(() => void press('F9'))
      settled()
      expect(set()).toEqual(['b'])
      expect(heard()).toMatch(/, selected, breakpoint set$/)
      expect(toasts()).toEqual([])
      act(() => void press('F9'))
      settled()
      expect(set()).toEqual([])
      expect(toasts()).toEqual([cleared(1)])
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.useRealTimers()
    }
  })

  it('says how many shapes, and clears only where every one of them has one', () => {
    select(['b'])
    runCommand(BREAKPOINT)
    select(['a', 'b', 'c'])
    expect(command(BREAKPOINT).title).toBe(breakpointTitle(3, false))
    expect(command(BREAKPOINT).title).toBe('Set a breakpoint on 3 shapes')
    runCommand(BREAKPOINT)
    expect(set()).toEqual(['a', 'b', 'c'])
    expect(command(BREAKPOINT).title).toBe('Clear the breakpoints of 3 shapes')
    runCommand(BREAKPOINT)
    expect(set()).toEqual([])
  })

  it('follows the selection: another shape, another title', () => {
    select(['b'])
    runCommand(BREAKPOINT)
    select(['c'])
    expect(command(BREAKPOINT).title).toBe('Set a breakpoint')
    select(['b'])
    expect(command(BREAKPOINT).title).toBe('Clear the breakpoint')
  })

  it('is greyed for a zone, a text and a note, with its own reason', () => {
    const zone = useDoc.getState().addNode({ kind: 'zone', layerId: doc().layers[0].id, x: 0, z: 400 })
    select([zone])
    expect(enabled(BREAKPOINT)).toBe(false)
    expect(commandUnavailable(BREAKPOINT)).toBe(TAKES_NONE)
    // With a shape that takes one beside it, the shape gets it and the zone none.
    select([zone, 'b'])
    expect(command(BREAKPOINT).title).toBe('Set a breakpoint')
    runCommand(BREAKPOINT)
    expect(set()).toEqual(['b'])
  })

  it(`refuses the one past ${MOST_BREAKPOINTS} and says so`, () => {
    const layerId = doc().layers[0].id
    const ids = Array.from({ length: MOST_BREAKPOINTS + 1 }, (_, index) => useDoc.getState().addNode({ kind: 'box', layerId, x: index * 150, z: 600 }))
    select(ids.slice(0, MOST_BREAKPOINTS))
    runCommand(BREAKPOINT)
    expect(set()).toHaveLength(MOST_BREAKPOINTS)
    select([ids[MOST_BREAKPOINTS]])
    runCommand(BREAKPOINT)
    expect(set()).toHaveLength(MOST_BREAKPOINTS)
    expect(toasts()).toContain(tooMany(MOST_BREAKPOINTS))
    expect(toasts()).toContain('24 breakpoints are the most. Clear one first.')
  })

  it.each([
    ['one is cleared', () => runCommand(BREAKPOINT)],
    ['all are cleared', () => runCommand(CLEAR_ALL)],
  ])('the refusal does not outlive the clearing it asks for: it goes when %s', (_, clear) => {
    const layerId = doc().layers[0].id
    const ids = Array.from({ length: MOST_BREAKPOINTS + 1 }, (_, index) => useDoc.getState().addNode({ kind: 'box', layerId, x: index * 150, z: 600 }))
    select(ids)
    runCommand(BREAKPOINT)
    expect(toasts()).toContain(tooMany(MOST_BREAKPOINTS))
    select([ids[0]])
    clear()
    expect(toasts()).not.toContain(tooMany(MOST_BREAKPOINTS))
  })

  it('is no change of the drawing: nothing new to undo, and the document is the same one', () => {
    const before = { doc: doc(), past: useDoc.getState().past.length }
    select(['b'])
    runCommand(BREAKPOINT)
    runCommand(BREAKPOINT)
    runCommand(BREAKPOINT)
    runCommand(CLEAR_ALL)
    expect(doc()).toBe(before.doc)
    expect(useDoc.getState().past).toHaveLength(before.past)
  })

  it('sets and clears in Basic too, where the three are filed with the data flow’s commands and say what they do in its words', () => {
    ui().setAppMode('basic')
    for (const id of [BREAKPOINT, CLEAR_ALL, TO_BREAKPOINT]) expect(command(id).group, id).toBe('Flow')
    expect(commandHint(BREAKPOINT)).toBe('The data flow pauses when a packet arrives here')
    select(['b'])
    runCommand(BREAKPOINT)
    expect(set()).toEqual(['b'])
    expect(command(BREAKPOINT).title).toBe('Clear the breakpoint')
    runCommand(CLEAR_ALL)
    expect(set()).toEqual([])
    expect(toasts()).toContain(clearedAllSaid(1))
    ui().setAppMode('factory')
    for (const id of [BREAKPOINT, CLEAR_ALL, TO_BREAKPOINT]) expect(command(id).group, id).toBe('Factory')
    expect(commandHint(BREAKPOINT)).toBe('The run pauses when work arrives here')
  })

  it('is found in Basic by the same words: “breakpoint” and “break” give it first for a selected shape', () => {
    ui().setAppMode('basic')
    select(['b'])
    expect(found('breakpoint')[0]).toBe(BREAKPOINT)
    expect(found('break')[0]).toBe(BREAKPOINT)
  })

  it('the jump to the next breakpoint is AI factory’s alone: in Basic it is greyed and says how the data flow gets there, with the key that plays it', () => {
    ui().setAppMode('basic')
    select(['b'])
    runCommand(BREAKPOINT)
    expect(enabled(TO_BREAKPOINT)).toBe(false)
    expect(commandUnavailable(TO_BREAKPOINT)).toBe('In Basic press Space: the data flow pauses at the next breakpoint')
    expect(commandMeta(TO_BREAKPOINT)?.only).toBe('factory')
  })
})

describe('“Clear all breakpoints”', () => {
  it('is greyed while none is set, and says so', () => {
    expect(command(CLEAR_ALL).title).toBe(CLEAR_ALL_TITLE)
    expect(enabled(CLEAR_ALL)).toBe(false)
    expect(commandUnavailable(CLEAR_ALL)).toBe(NONE_SET)
  })

  it('clears them and says how many, one as one', () => {
    select(['a', 'b', 'c'])
    runCommand(BREAKPOINT)
    runCommand(CLEAR_ALL)
    expect(set()).toEqual([])
    expect(toasts()).toContain(clearedAllSaid(3))
    expect(toasts().some((said) => /^Cleared 3 breakpoints\. \S+ puts them back\.$/.test(said))).toBe(true)
    select(['b'])
    runCommand(BREAKPOINT)
    runCommand(CLEAR_ALL)
    expect(toasts().some((said) => /^Cleared the breakpoint\. \S+ puts it back\.$/.test(said))).toBe(true)
  })
})

describe('“Clear all breakpoints” puts back what it cleared, until a breakpoint is next set or cleared', () => {
  /** A breakpoint on each of three shapes, and all cleared. */
  const threeCleared = (): void => {
    select(['a', 'b', 'c'])
    runCommand(BREAKPOINT)
    runCommand(CLEAR_ALL)
  }
  /** The command as a row reads it: its title, whether it can run, and why not. */
  const row = () => [command(CLEAR_ALL).title, enabled(CLEAR_ALL), enabled(CLEAR_ALL) ? undefined : commandUnavailable(CLEAR_ALL)]

  it('says how to put them back, is then called by what it will do and can run, and puts them back: by its command and by its key', () => {
    threeCleared()
    expect(shortcutLabel(CLEAR_ALL)).toBeDefined()
    expect(toasts()).toEqual([clearedAllSaid(3)])
    expect(row()).toEqual([PUT_BACK_TITLE, true, undefined])
    runCommand(CLEAR_ALL)
    expect(set()).toEqual(['a', 'b', 'c'])
    // Each sentence takes the other's down: the page never says both.
    expect(toasts()).toEqual([putBack(3)])
    expect(row()).toEqual([CLEAR_ALL_TITLE, true, undefined])
    // By its key, both ways: the chord with no function key.
    press('Alt+Shift+P')
    expect(set()).toEqual([])
    expect(toasts()).toEqual([clearedAllSaid(3)])
    press('Alt+Shift+P')
    expect(set()).toEqual(['a', 'b', 'c'])
    expect(toasts()).toEqual([putBack(3)])
  })

  it('while it puts back it is found by words of bringing back and not by words of taking away', () => {
    threeCleared()
    for (const typed of ['undo', 'restore', 'put back', 'bring back', 'breakpoints']) expect(found(typed), typed).toContain(CLEAR_ALL)
    for (const typed of ['remove', 'every']) expect(found(typed), typed).not.toContain(CLEAR_ALL)
    // Put back, it is the command that clears again, found as it was.
    runCommand(CLEAR_ALL)
    expect(found('remove')).toContain(CLEAR_ALL)
    expect(found('restore')).not.toContain(CLEAR_ALL)
  })

  it('is “Clear all breakpoints” again once a breakpoint is set or cleared since: greyed while none is set, with its reason, and it puts nothing back', () => {
    threeCleared()
    select(['b'])
    runCommand(BREAKPOINT)
    expect(row()).toEqual([CLEAR_ALL_TITLE, true, undefined])
    runCommand(BREAKPOINT)
    expect(row()).toEqual([CLEAR_ALL_TITLE, false, NONE_SET])
    runCommand(CLEAR_ALL)
    expect(set()).toEqual([])
  })

  it('promises nothing where every shape that had one is gone: greyed, with its reason; when Undo brings the shapes back it puts their breakpoints back again', () => {
    threeCleared()
    const steps = useDoc.getState().past.length
    useDoc.getState().removeNodes(['a', 'b', 'c'])
    expect(row()).toEqual([CLEAR_ALL_TITLE, false, NONE_SET])
    // The shapes went in more than one step of Undo: every one of them is taken back.
    while (useDoc.getState().past.length > steps) useDoc.getState().undo()
    expect(row()).toEqual([PUT_BACK_TITLE, true, undefined])
    runCommand(CLEAR_ALL)
    expect(set()).toEqual(['a', 'b', 'c'])
  })

  it('with one of the shapes gone it says how many are back: those of the shapes that are there', () => {
    threeCleared()
    useDoc.getState().removeNodes(['c'])
    runCommand(CLEAR_ALL)
    expect(set()).toEqual(['a', 'b'])
    expect(toasts()).toContain(putBack(2))
  })

  it('before a room its key is heard both ways: it clears, and pressed again puts them back', () => {
    select(['b'])
    runCommand(BREAKPOINT)
    ui().setPresenting(true)
    press('Alt+Shift+P')
    expect(set()).toEqual([])
    press('Alt+Shift+P')
    expect(set()).toEqual(['b'])
  })

  it('is no change of the drawing, cleared and put back: nothing new to undo, and the document is the same one', () => {
    const before = { doc: doc(), past: useDoc.getState().past.length }
    threeCleared()
    runCommand(CLEAR_ALL)
    expect(set()).toEqual(['a', 'b', 'c'])
    expect(doc()).toBe(before.doc)
    expect(useDoc.getState().past).toHaveLength(before.past)
  })

  it('while it puts back it is found by the thing’s own name, alone; put back, that name finds the command that clears, as it did', () => {
    threeCleared()
    expect(found('all breakpoints')).toEqual([CLEAR_ALL])
    runCommand(CLEAR_ALL)
    expect(command(CLEAR_ALL).title).toBe(CLEAR_ALL_TITLE)
    expect(found('all breakpoints')).toEqual([CLEAR_ALL])
  })

  it('the sentence that names the key goes in the change that ends the way back: a breakpoint set on another shape; what is cleared next says its own sentence alone', () => {
    threeCleared()
    // While the way back stands the sentence stays: selecting a shape ends nothing.
    select(['b'])
    expect(toasts()).toEqual([clearedAllSaid(3)])
    // Set, the key now clears this one: no sentence may still say that it puts three back. A set says nothing on the page.
    runCommand(BREAKPOINT)
    expect(row()).toEqual([CLEAR_ALL_TITLE, true, undefined])
    expect(toasts()).toEqual([])
    runCommand(BREAKPOINT)
    expect(toasts()).toEqual([cleared(1)])
  })

  it('by any road: where the store lets go of what was taken, the sentence goes with it', () => {
    threeCleared()
    setBreakpoints(doc(), ['b'], true)
    expect(toasts()).toEqual([])
  })

  it('a second “Clear all breakpoints” says its own sentence, and the page holds that one alone', () => {
    threeCleared()
    select(['b'])
    runCommand(BREAKPOINT)
    runCommand(CLEAR_ALL)
    expect(toasts()).toEqual([clearedAllSaid(1)])
    // And put back, the one that is back: the sentence of the clear goes with its way back, as it did.
    runCommand(CLEAR_ALL)
    expect(toasts()).toEqual([putBack(1)])
  })
})

describe('the jump to the next breakpoint', () => {
  it('is greyed while none is set, and says how to set one', () => {
    expect(command(TO_BREAKPOINT).title).toBe(NEXT_TITLE)
    expect(enabled(TO_BREAKPOINT)).toBe(false)
    expect(commandUnavailable(TO_BREAKPOINT)).toBe(SET_ONE_FIRST)
  })

  it('puts the run at the next arrival without playing, and says when no work arrives at one any more', () => {
    select(['b'])
    runCommand(BREAKPOINT)
    runCommand(TO_BREAKPOINT)
    expect(useRunDebug.getState().stopped).toMatchObject({ shape: 'b', why: 'breakpoint' })
    expect(useRun.getState().playing).toBe(false)
    for (let presses = 0; presses < 400 && !toasts().includes(NONE_AHEAD); presses++) runCommand(TO_BREAKPOINT)
    expect(toasts()).toContain(NONE_AHEAD)
  })

  it('in a run that goes in time: says nothing where it landed on a stop ahead; from the end of the run it lands on that first stop again and says, once, that it started over', () => {
    const saidByJump = (): string[] => toasts().filter((said) => (Object.values(JUMP_SAYS) as Array<string | null>).includes(said))
    select(['b'])
    runCommand(BREAKPOINT)
    const { motion } = useRun.getState()
    onTestFinished(() => useRun.getState().setMotion(motion))
    useRun.getState().setMotion('time')
    runCommand(TO_BREAKPOINT)
    const first = useRunDebug.getState().stopped!
    expect(first).toMatchObject({ shape: 'b', why: 'breakpoint' })
    expect(saidByJump()).toEqual([])
    useRun.getState().seek(first.run.ended)
    expect(useRun.getState().time).toBeGreaterThan(first.time)
    runCommand(TO_BREAKPOINT)
    expect(useRunDebug.getState().stopped).toMatchObject({ shape: 'b', time: first.time, why: 'breakpoint' })
    expect(useRun.getState().time).toBe(first.time)
    expect(useRun.getState().playing).toBe(false)
    expect(saidByJump()).toEqual([JUMP_SAYS.startedOver])
  })

  it('where no step of the story brings work to any breakpoint that is set: it moves nothing and says, once for the press, the sentence of the setting that names the shape; Play directly after does not say it again', () => {
    installBreakStops()
    const wont = willNotStop(shapeInSentence(doc().nodes.a.label), null)
    const saidOfIt = (): string[] => toasts().filter((said) => said === wont)
    select(['a'])
    runCommand(BREAKPOINT)
    useUI.setState({ toasts: [] })
    const stood = useRun.getState().beat
    runCommand(TO_BREAKPOINT)
    expect(toasts()).toEqual([wont])
    expect(useRunDebug.getState().stopped).toBeNull()
    expect(useRun.getState().beat).toBe(stood)
    useUI.setState({ toasts: [] })
    useRun.getState().play()
    expect(useRun.getState().playing).toBe(true)
    expect(saidOfIt()).toEqual([])
    useRun.getState().pause()
    runCommand(TO_BREAKPOINT)
    expect(saidOfIt()).toEqual([wont])
  })
})

describe('the way back to the breakpoint that a run left', () => {
  /** Observe, where a run goes in time, a breakpoint on b and the run put at the first arrival there: the stop, as the store holds it. */
  function atAStop() {
    ui().setFactoryView('observe')
    useRun.getState().wantPart('lead')
    useRun.getState().ensure()
    select(['b'])
    runCommand(BREAKPOINT)
    runCommand(TO_BREAKPOINT)
    return useRunDebug.getState().stopped!
  }

  it('is the fourth of the breakpoint’s commands, right after the jump, under its own title and second line, with no key', () => {
    const ids = allCommands().map((c) => c.id)
    expect(ids.indexOf(BACK_TO_BREAKPOINT)).toBe(ids.indexOf(TO_BREAKPOINT) + 1)
    expect(command(BACK_TO_BREAKPOINT)).toMatchObject({ title: BACK_TITLE, group: command(TO_BREAKPOINT).group })
    expect(command(BACK_TO_BREAKPOINT).keys ?? []).toEqual([])
    expect(shortcutLabel(BACK_TO_BREAKPOINT)).toBeUndefined()
    expect(commandMeta(BACK_TO_BREAKPOINT)?.only).toBe('factory')
  })

  it('is greyed before a run has stopped at a breakpoint, and says so; run, it moves nothing and says nothing', () => {
    expect(enabled(BACK_TO_BREAKPOINT)).toBe(false)
    expect(commandUnavailable(BACK_TO_BREAKPOINT)).toBe(NO_WAY_BACK.none)
    select(['b'])
    runCommand(BREAKPOINT)
    expect(commandUnavailable(BACK_TO_BREAKPOINT)).toBe(NO_WAY_BACK.none)
    runCommand(BACK_TO_BREAKPOINT)
    expect(useRunDebug.getState().stopped).toBeNull()
    expect(toasts()).toEqual([])
  })

  it('is greyed while the run stands at the stop, and says so; a step off it, it can run and says under its title what it does', () => {
    atAStop()
    expect(enabled(BACK_TO_BREAKPOINT)).toBe(false)
    expect(commandUnavailable(BACK_TO_BREAKPOINT)).toBe(NO_WAY_BACK.atIt)
    useRun.getState().stepForward()
    expect(enabled(BACK_TO_BREAKPOINT)).toBe(true)
    expect(commandUnavailable(BACK_TO_BREAKPOINT)).toBeUndefined()
    expect(commandHint(BACK_TO_BREAKPOINT)).toBe(BACK_HINT)
  })

  it('puts the run back at the stop it left, at rest: the stop is written again as it was, and the page says what it said at the stop and nothing more', () => {
    const stop = atAStop()
    const said = toasts()
    expect(said).toHaveLength(1)
    useRun.getState().stepForward()
    expect(toasts()).toEqual([])
    runCommand(BACK_TO_BREAKPOINT)
    expect(useRunDebug.getState().stopped).toEqual(stop)
    expect(useRun.getState().playing).toBe(false)
    expect(toasts()).toEqual(said)
    expect(commandUnavailable(BACK_TO_BREAKPOINT)).toBe(NO_WAY_BACK.atIt)
  })

  it('is greyed once the breakpoint of the stop is cleared, and says so; set again, it can run', () => {
    atAStop()
    useRun.getState().stepForward()
    runCommand(BREAKPOINT)
    expect(enabled(BACK_TO_BREAKPOINT)).toBe(false)
    expect(commandUnavailable(BACK_TO_BREAKPOINT)).toBe(NO_WAY_BACK.cleared)
    runCommand(BREAKPOINT)
    expect(enabled(BACK_TO_BREAKPOINT)).toBe(true)
  })

  it('in a story whose steps are other steps since the stop, because the piece of work is followed now, it is greyed and says what to do; let go, it can run', () => {
    // A story whose first step shows two hops at once; with its piece of work followed each hop is a step of its own.
    const told = scenario({ id: 's_told', name: 'One ticket', steps: [{ id: 's1', hops: [{ edge: 'e1' }, { edge: 'e2' }], say: 'A ticket reaches the agent, and CI runs.' }, { id: 's2', hops: [{ edge: 'e3' }], say: 'Done.' }] })
    const drawing = factoryDoc(
      [{ id: 'tickets', label: 'Tickets', role: 'source', every: 600 }, { id: 'agent', label: 'Agent', takes: 100 }, { id: 'ci', label: 'CI', takes: 200 }, { id: 'done', label: 'Done' }],
      [{ id: 'e1', from: 'tickets', to: 'agent' }, { id: 'e2', from: 'agent', to: 'ci' }, { id: 'e3', from: 'ci', to: 'done' }],
    )
    drawing.factory = { ...drawing.factory!, scenarios: [told] }
    resetApp(drawing)
    useUI.setState({ scenarioId: told.id })
    ui().setFactoryView('story')
    useRun.getState().wantPart('lead')
    useRun.getState().ensure()
    setBreakpoints(doc(), ['ci'], true)
    runCommand(TO_BREAKPOINT)
    const stop = useRunDebug.getState().stopped!
    expect(stop).toMatchObject({ shape: 'ci', beat: 0 })
    useRun.getState().stepForward()
    expect(enabled(BACK_TO_BREAKPOINT)).toBe(true)
    useRun.getState().follow(stop.case)
    expect(enabled(BACK_TO_BREAKPOINT)).toBe(false)
    expect(commandUnavailable(BACK_TO_BREAKPOINT)).toBe(NO_WAY_BACK.otherSteps)
    useRun.getState().follow(null)
    expect(enabled(BACK_TO_BREAKPOINT)).toBe(true)
  })

  it('is AI factory’s alone: in Basic it is filed with the data flow’s commands, greyed, and says which interface it belongs to', () => {
    atAStop()
    useRun.getState().stepForward()
    ui().setAppMode('basic')
    expect(command(BACK_TO_BREAKPOINT).group).toBe('Flow')
    expect(enabled(BACK_TO_BREAKPOINT)).toBe(false)
    expect(commandUnavailable(BACK_TO_BREAKPOINT)).toBe(FACTORY_ONLY)
  })

  it('the list of commands leads with it for its title typed whole, greyed where it cannot run and not once it can', () => {
    const first = () => listed(allCommands(), BACK_TITLE)[0]
    expect(first().command.id).toBe(BACK_TO_BREAKPOINT)
    expect(isEnabled(first().command)).toBe(false)
    atAStop()
    useRun.getState().stepForward()
    expect(first().command.id).toBe(BACK_TO_BREAKPOINT)
    expect(isEnabled(first().command)).toBe(true)
    // Its first word alone leads where it led before the command came: with the way back to what was looked at.
    for (const typed of ['back', 'go back']) expect(found(typed)[0], typed).toBe('visited.back')
  })
})

describe('the keys', () => {
  it.each(['F9', 'Alt+P'])('%s sets and clears a breakpoint on the selected shape, and the key is taken', (chord) => {
    select(['b'])
    expect(press(chord).defaultPrevented).toBe(true)
    expect(set()).toEqual(['b'])
    press(chord)
    expect(set()).toEqual([])
  })

  it('F9 with nothing selected changes nothing, also where the run stands at a stop', () => {
    select(['b'])
    press('F9')
    runCommand(TO_BREAKPOINT)
    expect(useRunDebug.getState().stopped?.shape).toBe('b')
    select([])
    press('F9')
    expect(set()).toEqual(['b'])
    expect(useRun.getState().playing).toBe(false)
  })

  it.each(['Shift+F9', 'Alt+J'])('%s goes on to the next breakpoint', (chord) => {
    select(['b'])
    press('F9')
    expect(press(chord).defaultPrevented).toBe(true)
    expect(useRunDebug.getState().stopped?.shape).toBe('b')
  })

  it('Shift+Mod+F9 clears them all', () => {
    select(['a', 'b'])
    press('F9')
    expect(press('Shift+Mod+F9').defaultPrevented).toBe(true)
    expect(set()).toEqual([])
  })

  it('are held by no other command', () => {
    expect(chordConflicts().filter((conflict) => conflict.ids.some((id) => id.startsWith('debug.')))).toEqual([])
  })

  it('are read from the commands: F9 first, then the chord with no function key', () => {
    expect(command(BREAKPOINT).keys).toEqual(['F9', 'Alt+P'])
    expect(command(CLEAR_ALL).keys).toEqual(['Alt+Shift+P', 'Shift+Mod+F9'])
    expect(command(TO_BREAKPOINT).keys).toEqual(['Shift+F9', 'Alt+J'])
  })
})

describe('the list of commands finds them by the words a person would type', () => {
  it('“breakpoint” and “break” give “Set a breakpoint” first with a shape selected', () => {
    select(['b'])
    for (const typed of ['breakpoint', 'break', 'set breakpoint', 'pause here', 'stop here']) expect(found(typed)[0], typed).toBe(BREAKPOINT)
  })

  it('with nothing selected the row is there, greyed', () => {
    const row = listed(allCommands(), 'breakpoint').find((one) => one.command.id === BREAKPOINT)
    expect(row).toBeDefined()
    expect(isEnabled(row!.command)).toBe(false)
  })

  it('“clear breakpoints” gives “Clear all breakpoints” first, “next breakpoint” the way on to the next', () => {
    select(['b'])
    runCommand(BREAKPOINT)
    select([])
    expect(found('clear breakpoints')[0]).toBe(CLEAR_ALL)
    expect(found('clear all breakpoints')[0]).toBe(CLEAR_ALL)
    expect(found('next breakpoint')[0]).toBe(TO_BREAKPOINT)
  })

  it('“leap” gives the jump to the next breakpoint first, where a breakpoint is set', () => {
    select(['b'])
    runCommand(BREAKPOINT)
    select([])
    expect(found('leap')[0]).toBe(TO_BREAKPOINT)
  })

  it('“debug” finds all three', () => {
    select(['b'])
    runCommand(BREAKPOINT)
    const ids = found('debug')
    for (const id of [BREAKPOINT, CLEAR_ALL, TO_BREAKPOINT]) expect(ids, id).toContain(id)
  })

  it('in Story “stop here” leads with the breakpoint, not with a command that copies the story', () => {
    ui().setFactoryView('story')
    select(['b'])
    expect(found('stop here')[0]).toBe(BREAKPOINT)
  })
})
