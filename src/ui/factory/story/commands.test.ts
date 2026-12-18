// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerViewCommands, VIEW_CHORDS } from '../../../commands/defs/factory'
import { registerAllCommands } from '../../../commands/defs/index'
import { press, resetApp, select, ui } from '../../../commands/defs/testkit'
import { FACTORY_ONLY } from '../../../commands/interface'
import { commandMeta, commandUnavailable } from '../../../commands/meta'
import { paletteRows } from '../../../commands/palette/model'
import {
  allCommands,
  canonicalChord,
  commandsForChord,
  getCommand,
  installHotkeys,
  isEnabled,
  runCommand,
  setSingleKeysEnabled,
} from '../../../commands/registry'
import { createDocument } from '../../../model/defaults'
import * as actions from './actions'
import { storyCommands } from './commands'
import { STORY_DEFAULTS, useStory } from './store'

/**
 * The Story view's commands against the table of the specification (docs/design/ai-factory-spec.md, 9.7), row by
 * row, and the nine the view keeps beyond it: the id, the title, the chord, the one action each runs, and that
 * none of them runs outside Story. The actions are another piece's and are stood in for here: what is pinned is
 * which one a command calls, and with what. One test at the end asks the real actions for their reasons.
 */

vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../../scene/interaction', async () => (await import('../../../commands/defs/standIns')).interactionStandIn())

/** `beats`: how many steps the stand-in for the store's `runBeats` counts; null lets the real one answer. */
const answers = vi.hoisted(() => ({ can: true, why: undefined as string | undefined, beats: 14 as number | null }))

vi.mock('./actions', () => {
  const names = [
    'record',
    'addStep',
    'takeWay',
    'takeFirstWay',
    'setRecorder',
    'editCaption',
    'editLook',
    'lightSelection',
    'otherWay',
    'goToWay',
    'toggleRoute',
    'nextProblem',
    'addNote',
    'showSelection',
    'setShows',
    'fold',
    'newStory',
    'keepPath',
    'branch',
    'retell',
    'recordFrom',
    'deleteStep',
    'moveStep',
    'removeImpossible',
    'goToStep',
    'goToSteps',
    'nameWork',
    'followStory',
    'exportStory',
    'commitDraft',
    'setStory',
    'setWorkName',
    'setStart',
    'setWhen',
  ]
  const module: Record<string, unknown> = Object.fromEntries(names.map((name) => [name, vi.fn()]))
  module.copyStory = vi.fn(async () => {})
  module.can = vi.fn(() => answers.can)
  module.whyNot = vi.fn(() => answers.why)
  return module
})

vi.mock('./store', async (original) => {
  const real = await original<typeof import('./store')>()
  return { ...real, runBeats: () => (answers.beats === null ? real.runBeats() : Array.from({ length: answers.beats })) }
})

/**
 * Every row that runs an action, in the order the commands are listed: the id, the chord, and the action it runs
 * with what. The first fifteen and `story.copy` are the table of 9.7 (its two switches come between them); the
 * last nine are the ones the view keeps beyond the table.
 */
const TABLE: ReadonlyArray<[id: string, chord: string | undefined, action: keyof typeof actions, args: unknown[]]> = [
  ['story.caption', 'Shift+Q', 'editCaption', []],
  ['story.addStep', 'Shift+6', 'addStep', []],
  ['story.wayOn.first', 'Shift+Z', 'takeFirstWay', []],
  ['story.problem.next', 'Shift+Y', 'nextProblem', []],
  ['story.note', undefined, 'addNote', []],
  ['story.shows', undefined, 'showSelection', []],
  ['story.fold', undefined, 'fold', []],
  ['story.deleteStep', undefined, 'deleteStep', []],
  ['story.stepEarlier', undefined, 'moveStep', [-1]],
  ['story.stepLater', undefined, 'moveStep', [1]],
  ['story.removeImpossible', undefined, 'removeImpossible', []],
  ['story.nameWork', undefined, 'nameWork', []],
  ['story.new', undefined, 'newStory', []],
  ['story.steps', undefined, 'goToSteps', []],
  ['story.end', undefined, 'goToStep', [13]],
  ['story.copy', undefined, 'copyStory', []],
  ['story.record', undefined, 'record', []],
  ['story.route', undefined, 'toggleRoute', []],
  ['story.otherWay', 'Shift+9', 'otherWay', []],
  ['story.branch', undefined, 'branch', []],
  ['story.retell', undefined, 'retell', []],
  ['story.export', undefined, 'exportStory', []],
  ['story.camera', undefined, 'followStory', []],
  ['story.look', undefined, 'editLook', []],
  ['story.lights', undefined, 'lightSelection', []],
]

/** The two switches that are a setting of the view and no action: the id and the setting each one turns. */
const SWITCHES = [
  ['story.dim', 'dim'],
  ['story.nameTag', 'nameTag'],
] as const

/** The twenty-seven, in their order: the eighteen of 9.7, then the nine kept. */
const IDS = [...TABLE.slice(0, 15).map(([id]) => id), ...SWITCHES.map(([id]) => id), ...TABLE.slice(15).map(([id]) => id)]

/** The nine the view keeps beyond the specification's table, last in the list. */
const KEPT = ['story.record', 'story.route', 'story.otherWay', 'story.branch', 'story.retell', 'story.export', 'story.camera', 'story.look', 'story.lights']

/** What gave way: a second way of doing what a shared command or another command of the table does, or an old name. */
const GONE = ['story.present', 'story.keepPath', 'story.buildUp', 'story.copyScript', 'story.nextProblem']

/** The titles, each as a keyboard types it: the eighteen as 9.7 writes them. */
const TITLES: Record<string, string> = {
  'story.caption': "Write this step's caption",
  'story.addStep': 'Add the next step',
  'story.wayOn.first': 'Add the next step along the main path',
  'story.problem.next': 'Go to the next step that cannot happen',
  'story.note': 'Add a step that is only a caption',
  'story.shows': 'Make the selected shapes appear at this step',
  'story.fold': "Remove this step's caption and tell it with the step before",
  'story.deleteStep': 'Delete this step',
  'story.stepEarlier': 'Move this step earlier',
  'story.stepLater': 'Move this step later',
  'story.removeImpossible': 'Remove the steps that cannot happen',
  'story.nameWork': 'Name the piece of work this story follows',
  'story.new': 'New story',
  'story.steps': 'Go to the list of steps',
  'story.end': 'Go to the last step',
  'story.dim': 'Dim what the step does not touch',
  'story.nameTag': 'Show the name tag on the work',
  'story.copy': 'Copy the story as text',
  'story.record': 'Record steps',
  'story.route': 'Show the route so far',
  'story.otherWay': 'Go to the next scenario that starts the same way',
  'story.branch': 'Copy the story up to this step and go on another way',
  'story.retell': 'Delete the steps after this one and record on from here',
  'story.export': 'Export the story',
  'story.camera': 'Zoom in on each step',
  'story.look': 'Change how the selected shape looks from this step on',
  'story.lights': 'Light the selection at this step',
}

/** The command the palette puts first for what was typed. */
const firstFound = (typed: string) => paletteRows(allCommands(), typed).find((row) => row.type === 'command')?.command.id

const mocked = () => Object.entries(actions).filter(([name]) => name !== 'can' && name !== 'whyNot') as Array<[string, ReturnType<typeof vi.fn>]>
/** Which actions were called since the last reset, each with its arguments. */
const calls = () => mocked().flatMap(([name, fn]) => fn.mock.calls.map((args) => [name, args] as const))

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())

beforeEach(() => {
  vi.clearAllMocks()
  answers.can = true
  answers.why = undefined
  answers.beats = 14
  setSingleKeysEnabled(true)
  resetApp()
  ui().setFactoryView('story')
  useStory.setState({ settings: { ...STORY_DEFAULTS }, recording: false, route: false, angle: null })
})

describe('the Story view’s commands', () => {
  it('are twenty-seven: the eighteen of the table in its order, then the nine kept, in the Factory group and Story’s own', () => {
    const registered = allCommands()
      .map((command) => command.id)
      .filter((id) => id.startsWith('story.'))
    expect(registered).toEqual(IDS)
    expect(registered).toHaveLength(27)
    expect(registered.slice(0, 18)).toEqual([
      'story.caption',
      'story.addStep',
      'story.wayOn.first',
      'story.problem.next',
      'story.note',
      'story.shows',
      'story.fold',
      'story.deleteStep',
      'story.stepEarlier',
      'story.stepLater',
      'story.removeImpossible',
      'story.nameWork',
      'story.new',
      'story.steps',
      'story.end',
      'story.dim',
      'story.nameTag',
      'story.copy',
    ])
    expect(registered.slice(18)).toEqual(KEPT)
    for (const id of IDS) {
      expect(getCommand(id)?.group, id).toBe('Factory')
      expect(commandMeta(id), id).toMatchObject({ only: 'factory', view: 'story' })
      expect(getCommand(id)?.keywords?.trim(), id).toBeTruthy()
    }
  })

  it('say in their second line what a press does now: a step goes after the last step, a new story has no steps yet, and "explain" finds the caption', () => {
    expect(commandMeta('story.addStep')?.hint).toBe('After the last step: along the only connector, or you choose')
    expect(commandMeta('story.new')?.hint).toBe('A new scenario with no steps yet, its name ready for typing')
    expect(commandMeta('story.caption')?.hint).toBe('In the Story tab. With no steps yet: keeps the path first')
    expect(getCommand('story.caption')?.keywords?.split(' ')).toContain('explain')
    // What the list of commands gives in Story for the words a person would type: the command is among the first rows.
    const firstRows = (typed: string, count: number) =>
      paletteRows(allCommands(), typed)
        .flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
        .slice(0, count)
    expect(firstRows('explain', 3)).toContain('story.caption')
    expect(firstRows('add a step', 2)).toContain('story.addStep')
    // No second line of the view says "the lead" or "ways on" to a person any more.
    for (const id of ['story.addStep', 'story.new', 'story.caption']) expect(commandMeta(id)?.hint, id).not.toMatch(/the lead|ways on/i)
  })

  it('have the titles of the table, and the palette finds each by its title as a keyboard types it', () => {
    expect(Object.keys(TITLES)).toEqual(IDS)
    for (const id of IDS) {
      const title = getCommand(id)?.title
      expect(title, id).toBe(TITLES[id])
      // No typographic apostrophe or quote: what is typed into the palette is a keyboard's.
      expect(title, id).toMatch(/^[\x20-\x7e]+$/)
      expect(firstFound(TITLES[id]), id).toBe(id)
    }
    expect(firstFound("step's caption")).toBe('story.caption')
    expect(firstFound("this step's")).toBe('story.caption')
    // The piece of work a story follows is "the lead"; "the camera follows" is the playback's, in every view.
    expect(Object.values(TITLES).filter((title) => /the work\b/i.test(title))).toEqual(['Show the name tag on the work'])
    expect(Object.values(TITLES).filter((title) => /camera follows/i.test(title))).toEqual([])
  })

  it('have five chords, each on what the grammar of the keys gives it, and none on Shift+5 or Shift+7', () => {
    for (const [id, chord] of TABLE) expect(getCommand(id)?.keys, id).toEqual(chord === undefined ? undefined : [chord])
    for (const [id] of SWITCHES) expect(getCommand(id)?.keys, id).toBeUndefined()
    const bound = Object.fromEntries(IDS.flatMap((id) => (getCommand(id)?.keys ?? []).map((key) => [canonicalChord(key), id])))
    expect(bound).toEqual({
      // Add one of what this view makes; go to the next thing that needs a look; do what is offered here; edit
      // what is here; the next in this view's list (2.6).
      'Shift+6': 'story.addStep',
      'Shift+Y': 'story.problem.next',
      'Shift+Z': 'story.wayOn.first',
      'Shift+Q': 'story.caption',
      'Shift+9': 'story.otherWay',
    })
    for (const chord of Object.keys(bound)) expect(VIEW_CHORDS).toContain(chord)
    // Shift+8 is the one a view may use that Story leaves free.
    expect(VIEW_CHORDS.filter((chord) => !(chord in bound))).toEqual(['Shift+8'])
    // Presenting and making a scenario from what is here are shared commands: nothing of Story's is on their chords.
    const shared = (chord: string) => commandsForChord(chord).map((command) => command.id)
    expect(shared('Shift+5')).toContain('factory.present')
    expect(shared('Shift+7')).toContain('scenario.fromHere')
    expect([...shared('Shift+5'), ...shared('Shift+7')].filter((id) => id.startsWith('story.'))).toEqual([])
    // One command on each chord of Story's, among everything a person can press while Story is open.
    for (const [chord, id] of Object.entries(bound)) {
      const here = commandsForChord(chord).filter((command) => !/^(build|simulate|observe)\./.test(command.id))
      expect(here.map((command) => command.id), chord).toEqual([id])
    }
  })

  it('no longer have the five that gave way: presenting and keeping a path are shared, two were renamed', () => {
    for (const id of GONE) expect(getCommand(id), id).toBeUndefined()
    expect(getCommand('factory.present')?.title).toBeTruthy()
    expect(getCommand('scenario.fromHere')?.title).toBeTruthy()
    // What was renamed is found under its new id by the title it always had.
    expect(firstFound('Copy the story as text')).toBe('story.copy')
    expect(firstFound('Go to the next step that cannot happen')).toBe('story.problem.next')
  })

  it('each run the one action the table names, with what it names, and nothing else', () => {
    for (const [id, , action, args] of TABLE) {
      vi.clearAllMocks()
      expect(runCommand(id), id).toBe(true)
      expect(calls(), id).toEqual([[action, args]])
    }
  })

  it('go to the last step of however many there are', () => {
    answers.beats = 27
    runCommand('story.end')
    expect(calls()).toEqual([['goToStep', [26]]])
  })

  it('turn the two switches of the telling, and say which are on', () => {
    for (const [id, setting] of SWITCHES) {
      const before = useStory.getState().settings[setting]
      expect(before, id).toBe(true)
      expect(getCommand(id)?.checked?.(), id).toBe(before)
      runCommand(id)
      expect(useStory.getState().settings[setting], id).toBe(!before)
      expect(getCommand(id)?.checked?.(), id).toBe(!before)
      runCommand(id)
      expect(useStory.getState().settings[setting], id).toBe(before)
    }
    expect(calls()).toEqual([])
  })

  it('tick "Zoom in on each step" while the story holds the camera, whatever the switch was left at', () => {
    const camera = getCommand('story.camera')
    expect(camera?.checked?.()).toBe(false)
    useStory.setState({ angle: { azimuth: 0.5, polar: 1 } })
    expect(camera?.checked?.()).toBe(true)
  })

  it('tick Record and the route while they are on', () => {
    for (const [id, state] of [
      ['story.record', 'recording'],
      ['story.route', 'route'],
    ] as const) {
      expect(getCommand(id)?.checked?.(), id).toBe(false)
      useStory.setState({ [state]: true })
      expect(getCommand(id)?.checked?.(), id).toBe(true)
    }
  })

  it('ask the actions whether they can run, by their own id, and show the sentence the actions give', () => {
    for (const id of IDS) {
      vi.clearAllMocks()
      answers.can = true
      expect(isEnabled(getCommand(id)!), id).toBe(true)
      expect(vi.mocked(actions.can).mock.calls, id).toEqual([[id]])
      answers.can = false
      answers.why = `Why ${id} cannot run`
      expect(isEnabled(getCommand(id)!), id).toBe(false)
      expect(commandUnavailable(id), id).toBe(`Why ${id} cannot run`)
      expect(vi.mocked(actions.whyNot).mock.calls.at(-1), id).toEqual([id])
      expect(runCommand(id), id).toBe(false)
      expect(calls(), id).toEqual([])
    }
  })

  it('run from their chords with real key presses while Story is open', () => {
    const chords = TABLE.filter(([, chord]) => chord !== undefined)
    expect(chords).toHaveLength(5)
    for (const [id, chord, action, args] of chords) {
      vi.clearAllMocks()
      const event = press(chord!)
      expect(calls(), `${id} on ${chord}`).toEqual([[action, args]])
      expect(event.defaultPrevented, chord).toBe(true)
    }
  })

  it('leave Shift+5 and Shift+7 to the shared commands: neither key runs anything of Story’s', () => {
    press('Shift+5')
    press('Shift+7')
    expect(calls()).toEqual([])
    expect(actions.can).not.toHaveBeenCalled()
  })

  it('do not run in another view: disabled, saying where to go, and their chords do nothing of Story’s', () => {
    for (const view of ['build', 'simulate', 'observe'] as const) {
      ui().setFactoryView(view)
      for (const id of IDS) {
        expect(isEnabled(getCommand(id)!), `${id} in ${view}`).toBe(false)
        expect(commandUnavailable(id), `${id} in ${view}`).toMatch(/^Go to Story first \(.+\)$/)
        expect(runCommand(id), `${id} in ${view}`).toBe(false)
      }
      for (const [, chord] of TABLE) if (chord !== undefined) press(chord)
      expect(calls(), view).toEqual([])
      // The view was never asked: its own condition is not what stops a command there.
      expect(actions.can).not.toHaveBeenCalled()
    }
    expect(useStory.getState().settings).toEqual(STORY_DEFAULTS)
  })

  it('do not run in Basic, though Story is the view that was open last, and have no keys there', () => {
    ui().setAppMode('basic')
    for (const id of IDS) {
      expect(isEnabled(getCommand(id)!), id).toBe(false)
      expect(commandUnavailable(id), id).toBe(FACTORY_ONLY)
      expect(runCommand(id), id).toBe(false)
      expect(getCommand(id)?.keys, id).toBeUndefined()
    }
    for (const [, chord] of TABLE) if (chord !== undefined) press(chord)
    expect(calls()).toEqual([])
    ui().setAppMode('factory')
    expect(getCommand('story.caption')?.keys).toEqual(['Shift+Q'])
    expect(getCommand('story.otherWay')?.keys).toEqual(['Shift+9'])
  })

  it('leave the selection alone: a step is deleted by its command, never by taking a shape off the stage', () => {
    select(['a'])
    runCommand('story.deleteStep')
    expect(calls()).toEqual([['deleteStep', []]])
    expect(ui().selection.nodeIds).toEqual(['a'])
  })

  it('cannot be given a chord outside the six a view may use: the registration throws and nothing changes', () => {
    // Shift+5 and Shift+7 among them: they are the shared commands' in every view.
    for (const chord of ['Shift+5', 'Shift+7', 'Shift+J', 'P', 'Y', "'", 'PageDown', 'Shift+1', 'Mod+E', 'Delete', 'Enter']) {
      const wrong = storyCommands().map((def) => (def.id === 'story.note' ? { ...def, keys: [chord] } : def))
      expect(() => registerViewCommands('story', wrong), chord).toThrow(`story.note: ${chord} is not a chord a view may use`)
    }
    // Two commands on one of the six are refused as well.
    const twice = storyCommands().map((def) => (def.id === 'story.note' ? { ...def, keys: ['Shift+Y'] } : def))
    expect(() => registerViewCommands('story', twice)).toThrow('story.note: Shift+Y is the chord of story.problem.next already')
    expect(getCommand('story.note')?.keys).toBeUndefined()
    expect(getCommand('story.problem.next')?.keys).toEqual(['Shift+Y'])
    // As written, the list is one the registration takes.
    expect(() => registerViewCommands('story', storyCommands())).not.toThrow()
    expect(allCommands().filter((command) => command.id.startsWith('story.'))).toHaveLength(27)
  })

  it('have a reason for every command that cannot run, from the real actions: on a diagram with nothing drawn', async () => {
    const real = await vi.importActual<typeof import('./actions')>('./actions')
    answers.beats = null
    resetApp(createDocument('Nothing drawn'))
    ui().setFactoryView('story')
    const cannot: string[] = []
    for (const id of IDS) {
      // The view knows every one of its commands by the id it is registered under.
      expect(real.whyNot(id), id).not.toBe('Story has no such command')
      if (real.can(id)) continue
      cannot.push(id)
      expect(real.whyNot(id)?.trim(), id).toBeTruthy()
    }
    // With nothing drawn there is no step to write, move, fold or go to, and nothing to keep, copy or export.
    for (const id of ['story.caption', 'story.fold', 'story.deleteStep', 'story.stepEarlier', 'story.stepLater', 'story.end', 'story.copy', 'story.export']) {
      expect(cannot, id).toContain(id)
    }
    // A command that says it can run there does what it says there: a new scenario, and the three switches of
    // the telling. Nothing else is offered: "Name the piece of work this story follows" has no field "One piece of work" to put the cursor in (9.4,
    // "A new diagram"), so it is greyed like the rest and not a row that closes the palette and does nothing.
    expect(IDS.filter((id) => !cannot.includes(id))).toEqual(['story.new', 'story.dim', 'story.nameTag', 'story.camera'])
    // Its reason is the one the commands that need a factory give there, and something a person can do next.
    expect(real.whyNot('story.nameWork')).toBe(real.whyNot('story.copy'))
    expect(real.whyNot('story.nameWork')).toMatch(/^Draw a factory first/)
  })
})
