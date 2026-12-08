// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { registerViewCommands } from '../../commands/defs/factory'
import { getCommand, setSingleKeysEnabled } from '../../commands/registry'
import { chipWords } from '../../factory'
import { adviseFactory } from '../../factory/advice'
import { readFactory } from '../../factory/engine'
import type { RunState } from '../../factory/runStore'
import { scenariosOf } from '../../model/factory'
import { buildCommands } from '../../ui/factory/build/commands'
import { placeTable } from '../../ui/tutorials/places'
import { shapeNamed } from '../facts'
import type { Facts } from '../types'
import { tokensOf, wordsAsText } from '../words'
import { tutorial } from './factory'
import { asItBegins, checksOf, factsAsItOpens, itIsDoneByItsMoves, namesSaid, readAsDocument, selecting, sentencesOf, shapeNames, shapesAsked, taskOf, withRun, withUi } from './shared/tableTesting'
import type { Moves } from './shared/tableTesting'

vi.mock('../../export', () => ({ quickExport: vi.fn(async () => {}), copyImageToClipboard: vi.fn(async () => {}) }))
vi.mock('../../persistence', () => ({ startNewDocument: vi.fn(), openFromFile: vi.fn(async () => {}), saveToFile: vi.fn() }))
vi.mock('../../scene/interaction', () => ({ cancelActiveGesture: vi.fn(() => false) }))

/*
 * "A first factory" held against the app with no browser: its practice drawing, the shapes it names, and what
 * tells each task done: not as it begins, by its own thing, and not by another. What every lesson is held to
 * alike is in ../doors.test.ts.
 */

beforeAll(() => {
  registerAllCommands()
  // As the view's own folder does when the app has loaded it (src/ui/factory/build/index.ts).
  registerViewCommands('build', buildCommands())
})

/** The app's own names a sentence says, beside what is written on the shapes. */
const APP_NAMES = new Set(['Play'])

type Advice = RunState['advice']
/** The list of what is worth fixing, by the ids the app gives its three things on this drawing. */
const advice = (...ids: string[]): Advice => ids.map((id) => ({ id })) as unknown as Advice
const TO_FIX = ['loopWithoutLimit:n_agent', 'badEndsHere:n_ci:failed', 'unreached:n_staging']

/** The lesson's first task begins with Build's list closed and the three things to fix in it, as a browser that remembers nothing has them. */
function opens(): Facts {
  const facts = factsAsItOpens(tutorial)
  return withRun(withUi(facts, { dock: { ...facts.ui.dock, build: { ...facts.ui.dock.build, open: false } } }), { advice: advice(...TO_FIX) })
}

/** What a person's keys do to the app's state, one task at a time. */
const DO: Moves = {
  play: [(facts) => withRun(facts, { status: 'ready', beat: 2, playing: true })],
  dock: [(facts) => withUi(facts, { dock: { ...facts.ui.dock, build: { ...facts.ui.dock.build, open: true } } })],
  next: [(facts) => selecting(facts, ['Coding agent'])],
  // As the app does: the loop is closed, and "Coding agent can give up…" comes in its place. Three before, three after.
  fix: [(facts) => ({ ...withRun(facts, { advice: advice('badEndsHere:n_agent:gaveUp', ...TO_FIX.slice(1)) }), undo: facts.undo + 1 })],
}

const before = (id: string): Facts => asItBegins(tutorial, DO, id, opens())

describe('the practice drawing of “A first factory”', () => {
  it('is the example “A line to finish”', () => {
    expect(tutorial.drawing().name).toBe('Practice: A line to finish')
  })

  it('has three things left to fix, the first about Coding agent, and the first fix closes its loop', () => {
    const doc = tutorial.drawing()
    const found = adviseFactory(doc, readFactory(doc))
    expect(found.map((finding) => finding.id)).toEqual(TO_FIX)
    expect(shapeNamed({ doc }, 'Coding agent')?.id).toBe('n_agent')
    expect(found[0].fixes.length).toBeGreaterThan(0)
  })

  it('is read as a document with nothing repaired', () => {
    expect(readAsDocument(tutorial)).toEqual({ warnings: [], repairs: 0 })
  })
})

describe('the table of “A first factory”', () => {
  it('runs in AI factory, opens in Build, flat, and opens no chat', () => {
    expect([tutorial.id, tutorial.app, tutorial.view, tutorial.opens?.view, tutorial.opens?.mode]).toEqual(['factory', 'factory', undefined, 'build', '2d'])
    expect(tutorial.tasks.map((task) => task.id)).toEqual(['play', 'dock', 'next', 'fix'])
    // The chat is named at the end and is no task: its first button would save the practice drawing into a workspace.
    expect(tutorial.tasks.some((task) => task.keys.some((act) => 'run' in act && act.run.startsWith('agent.')))).toBe(false)
    expect(tutorial.end).toContain('{agent.chat}')
  })

  it('says both ways of opening the list: the key, and the words of the chip above the drawing without their count', () => {
    const doc = tutorial.drawing()
    const graph = readFactory(doc)
    const chip = chipWords({ run: null, status: 'none', graph, scenario: scenariosOf(doc)[0], part: 'lead', advice: adviseFactory(doc, graph), whatIf: null, alone: false, lastChange: null, now: 0 })
    expect(chip.after).toBe('3 worth fixing')
    const { say } = taskOf(tutorial, 'dock')
    const quoted = /“([^”]+)”/.exec(say)?.[1] ?? ''
    // What the sentence quotes is what the button says, less its count, which changes with every fix.
    expect(quoted).not.toBe('')
    expect(chip.after.endsWith(` ${quoted}`)).toBe(true)
    expect(say).not.toMatch(/\d/)
    expect(say).toContain('{factory.dock}')
    // The ring is round the words themselves, which are the button: the rest of the chip opens nothing.
    expect(taskOf(tutorial, 'dock').point).toEqual({ place: 'strip.fix' })
    expect(placeTable()['strip.fix']).toBe('[data-testid="run-chip-after"]')
  })

  it('points at the list for the fix, not at a shape: by the chip’s button the shape the fix is about is another than by the key', () => {
    // By the key the first thing is in hand (Coding agent), by the chip's button the second (CI pipeline): a ring
    // round either shape is round the wrong one by the other door. The fix offered is in the list by both, and the
    // ring stands round it; the task before points at the row of the first thing that is not in hand.
    expect(taskOf(tutorial, 'fix').point).toEqual({ place: 'dock.fix' })
    expect(taskOf(tutorial, 'next').point).toEqual({ place: 'dock.thing' })
    expect(tutorial.tasks.some((task) => 'shape' in task.point)).toBe(false)
    const found = adviseFactory(tutorial.drawing(), readFactory(tutorial.drawing()))
    expect([found[0].id, found[1].id]).toEqual([TO_FIX[0], TO_FIX[1]])
    expect(found[1].fixes.length).toBeGreaterThan(0)
  })

  it('says both ways of fixing: the key, and the fix offered in the list, in the words of the command’s own title', () => {
    const { say } = taskOf(tutorial, 'fix')
    expect(say).toContain('{build.fix}')
    expect(say).toMatch(/, or click the fix offered\b.* in the list\.$/)
    expect(getCommand('build.fix')?.title).toContain('fix offered')
    // The list is said first where it is shown: in the tick line of the task that opens it.
    expect(taskOf(tutorial, 'dock').then).toMatch(/^The list\b/)
  })

  it('says of no thing to fix that it is the first: the chip’s button opens the list on the first, and the key then goes to the second', () => {
    for (const { where, text } of sentencesOf(tutorial)) expect(text, where).not.toMatch(/\bfirst\b/i)
    expect(tutorial.about).not.toMatch(/\bfirst\b/i)
  })

  it('differs from the brief’s end, which is over the length once single-key shortcuts are off', () => {
    const was = 'Go on with {build.finding.next} and {build.fix}. {agent.chat} opens a chat with an agent that draws for you.'
    expect(wordsAsText(was).length).toBeLessThanOrEqual(120)
    setSingleKeysEnabled(false)
    try {
      expect(wordsAsText(was).length).toBeGreaterThan(120)
      expect(wordsAsText(tutorial.end ?? '').length).toBeLessThanOrEqual(120)
    } finally {
      setSingleKeysEnabled(true)
    }
  })

  it('names one key and the chat at the end', () => {
    expect(tokensOf(tutorial.end ?? '')).toEqual(['build.finding.next', 'agent.chat'])
  })

  it('carries each task out by the one command its sentence names', () => {
    expect(tutorial.tasks.map((task) => task.keys)).toEqual([[{ run: 'run.toggle' }], [{ run: 'factory.dock' }], [{ run: 'build.finding.next' }], [{ run: 'build.fix' }]])
    for (const task of tutorial.tasks) for (const act of task.keys) if ('run' in act) expect(task.say, task.id).toContain(`{${act.run}}`)
  })

  it('selects no shape and points at none, and a capital inside a sentence is a shape’s name or one of the app’s own', () => {
    const known = shapeNames(tutorial)
    expect(shapesAsked(tutorial)).toEqual([])
    for (const task of tutorial.tasks) expect(namesSaid(task.say).filter((name) => !known.has(name) && !APP_NAMES.has(name)), `${task.id}.say`).toEqual([])
  })
})

describe('what tells each task of “A first factory” done', () => {
  itIsDoneByItsMoves(tutorial, DO, opens)

  it('asks for another selection than the task began with, and for something selected', () => {
    const began = selecting(before('next'), ['Reviewer'])
    const [done] = checksOf(taskOf(tutorial, 'next'))
    expect(done(began, began)).toBe(false)
    expect(done(withUi(began, { selection: { nodeIds: [], edgeIds: [] } }), began)).toBe(false)
    expect(done(selecting(began, ['Coding agent']), began)).toBe(true)
  })

  it('goes on after the pointer’s way too: the list opened on the first thing, its shape marked, and the key marks the next', () => {
    // As the app leaves it after a click on the chip’s words: the dock open, Coding agent selected.
    const began = selecting(before('next'), ['Coding agent'])
    const [done] = checksOf(taskOf(tutorial, 'next'))
    expect(done(began, began)).toBe(false)
    expect(done(selecting(began, ['CI pipeline']), began)).toBe(true)
    // And the fix of that second thing is a fix: it is gone from the list, and the drawing was changed for it.
    const atFix = selecting(began, ['CI pipeline'])
    const [fixed] = checksOf(taskOf(tutorial, 'fix'))
    expect(fixed({ ...withRun(atFix, { advice: advice('badEndsHere:n_agent:gaveUp', TO_FIX[2]) }), undo: atFix.undo + 1 }, atFix)).toBe(true)
  })

  it('never counts the list: the fix is done when a thing that was to fix is gone and the drawing was changed for it', () => {
    const began = before('fix')
    const [done] = checksOf(taskOf(tutorial, 'fix'))
    const fixed = DO.fix[0](began)
    expect(fixed.run.advice).toHaveLength(began.run.advice.length)
    expect(done(fixed, began)).toBe(true)
    // A change of the drawing that fixes nothing, and a list that changed with no change of the drawing.
    expect(done({ ...began, undo: began.undo + 1 }, began)).toBe(false)
    expect(done(withRun(began, { advice: advice(...TO_FIX.slice(1)) }), began)).toBe(false)
    // One more thing to fix is not a fix.
    expect(done({ ...withRun(began, { advice: advice(...TO_FIX, 'unreached:n_other') }), undo: began.undo + 1 }, began)).toBe(false)
  })
})
