// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { factoryCommands, installViewChords, registerViewCommands, VIEW_CHORDS } from '../../../commands/defs/factory'
import { press } from '../../../commands/defs/testkit'
import { FACTORY_ONLY } from '../../../commands/interface'
import { commandHint, commandMeta, commandUnavailable, splitDefs } from '../../../commands/meta'
import { oldTitlesOf } from '../../../commands/oldTitles'
import { paletteRows } from '../../../commands/palette/model'
import { allCommands, canonicalChord, chordConflicts, formatChord, getCommand, installHotkeys, isEnabled, registerCommands, runCommand, setSingleKeysEnabled, shortcutLabel } from '../../../commands/registry'
import { factoryGraph, openScenario, pickScenario, REDO_DELAY, registerConstraint, runReader, useRun } from '../../../factory'
import { factoryDoc } from '../../../factory/engine/testkit'
import { findingsOf } from '../../../factory/findings'
import { constraintOf } from '../../../factory/waits'
import { KEEP_ARRIVING_FIRST, KEEP_ARRIVING_TITLE } from '../../../factory/words/loadTitles'
import { createDocument } from '../../../model/defaults'
import { factoryOf, scenariosOf } from '../../../model/factory'
import type { ArchDocument, NodeFactory } from '../../../model/types'
import { loadSample } from '../../../samples'
import { useDoc } from '../../../store/docStore'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
import { viewSuggestions } from '../../agent/suggestions'
import { factoryViewParts, registerFactoryView } from '../slots'
import { WITHOUT_WHAT_IF_TITLE, WRITE_WHAT_IF_DOES, WRITE_WHAT_IF_TITLE } from '../whatIfWords'
import { Card } from './card/Card'
import { PUSH_TITLE, simulateCommands } from './commands'
import { enter, hint, leave, suggestions } from './enter'
import { Extras } from './Extras'
import { scorecard } from './model/score'
import { thingsToTry, verdict } from './model/verdict'
import { inForce, whatIfsOf } from './model/whatIf'
import { onStage, putOnStage } from './session'
import { initialSimulate, useSimulate } from './store'

/**
 * The Simulate view's commands on the real registry, the real stores and the real engine
 * (docs/design/ai-factory-spec.md, 10.8): the table row by row (id, title, chord), the first version's commands
 * that stay without a chord, that the six chords of a view are kept to, that none runs outside the view, that
 * each one that cannot run says what to do first, and what the ones that are more than a call of `session.ts`
 * do. And the two buttons that run them from the playback bar, in a DOM without layout; what opening the view
 * does and does not do; what it registers (10.10); its sentence for the status bar and what it offers in the
 * Agent tab (12.4).
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// jsdom lays nothing out and so scrolls nothing: the kit's menu asks for its highlighted row to be in view.
Element.prototype.scrollIntoView ??= () => {}

/** The table of the specification's 10.8, row by row and in its order: id, title, chord. */
const TABLE: ReadonlyArray<[id: string, title: string, chord?: string]> = [
  ['simulate.here', 'Try a change here', 'Shift+Q'],
  ['simulate.bottleneck', 'Go to where work waits most', 'Shift+Y'],
  ['simulate.whatIf.new', 'What if…', 'Shift+6'],
  ['simulate.whatIf.previous', 'Previous what-if', 'Shift+8'],
  ['simulate.whatIf.next', 'Next what-if', 'Shift+9'],
  ['simulate.try', 'Try the card’s first suggestion', 'Shift+Z'],
  ['simulate.whatIf.none', WITHOUT_WHAT_IF_TITLE],
  ['simulate.whatIf.rename', 'Rename the what-if'],
  ['simulate.whatIf.delete', 'Delete the what-if'],
  ['simulate.whatIf.adopt', WRITE_WHAT_IF_TITLE],
  ['simulate.here.reset', 'Take this shape’s changes out of the what-if'],
  ['simulate.load.stream', KEEP_ARRIVING_TITLE],
  ['simulate.load.listed', 'Send only the work this scenario lists'],
  ['simulate.length.day', 'Run for a working day'],
  ['simulate.length.fullDay', 'Run for a day and a night'],
  ['simulate.length.week', 'Run for a working week'],
  ['simulate.length.fullWeek', 'Run for a whole week'],
  ['simulate.length.month', 'Run for a month'],
  ['simulate.length.untilDone', 'Run until the work is done'],
  ['simulate.shapes', 'Show the shapes table'],
  ['simulate.card', 'Fold or unfold the scorecard'],
  ['simulate.copy', 'Copy the results as text'],
]

/** What the first version has beyond that table. It stays, after the table and without a chord. */
const KEPT: ReadonlyArray<[id: string, title: string]> = [
  ['simulate.push', 'Double the work that arrives'],
  ['simulate.swap', 'Swap the two runs'],
  ['simulate.compare.with', 'Compare with…'],
  ['simulate.results.next', 'Results: next tab'],
  ['simulate.whatIf.duplicate', 'Duplicate the what-if'],
  ['simulate.whatIf.keep', 'Keep the what-if’s changes in this scenario'],
  ['simulate.here.more', 'One more working at the same time here'],
  ['simulate.here.fewer', 'One fewer working at the same time here'],
  ['simulate.here.slower', 'Twice as slow here'],
  ['simulate.here.faster', 'Twice as fast here'],
  ['simulate.here.skip', 'Skip this shape'],
]

const IDS = [...TABLE, ...KEPT].map(([id]) => id)

/** The lengths a run can have, as the commands name them. */
const LENGTH_IDS = ['day', 'fullDay', 'week', 'fullWeek', 'month', 'untilDone']

/** Tickets every 10 min, an agent that takes 15, a reviewer who takes 20, a merge with no limit, and a note. */
function line(): ArchDocument {
  return factoryDoc(
    [
      { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 600, makes: 'task' },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 900 },
      { id: 'review', label: 'Reviewer', by: 'person', workers: 1, takes: 1200 },
      { id: 'merge', label: 'Merge', workers: 0, takes: 0 },
      { id: 'note', label: 'A note', role: 'none' },
    ],
    [
      { id: 'e1', from: 'src', to: 'agent' },
      { id: 'e2', from: 'agent', to: 'review' },
      { id: 'e3', from: 'review', to: 'merge' },
    ],
  )
}

const ui = () => useUI.getState()
const docs = () => useDoc.getState()
const enabled = (id: string) => isEnabled(getCommand(id)!)
const why = (id: string) => commandUnavailable(id)
const checked = (id: string) => getCommand(id)!.checked?.()
const said = () => ui().toasts.map((toast) => toast.message)
const select = (nodeIds: string[], edgeIds: string[] = []) => ui().select({ nodeIds, edgeIds })
/** The run follows the document a quarter of a second after the last change. */
const settle = () => vi.advanceTimersByTime(REDO_DELAY + 50)
/** The number in force for a shape, with the what-if on the stage. */
const now = (node: string, field: string) => inForce(factoryGraph(), openScenario(), onStage(), { node }, field)?.value
const drawn = (node: string) => docs().doc.nodes[node].factory as Partial<NodeFactory>

/** The same line, with a diagram inside the agent: work that comes to it goes through Planning in there. */
function nested(): ArchDocument {
  return factoryDoc(
    [
      { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 600, makes: 'task' },
      { id: 'chief', label: 'Chief of staff', by: 'agent', workers: 1, takes: 900, inside: 'in' },
      { id: 'merge', label: 'Merge', workers: 0, takes: 0 },
    ],
    [
      { id: 'e1', from: 'src', to: 'chief' },
      { id: 'e2', from: 'chief', to: 'merge' },
    ],
    { in: { shapes: [{ id: 'plan', label: 'Planning', by: 'agent', workers: 1, takes: 300 }], connectors: [] } },
  )
}

/** The built-in scenario: a stream for a working day. */
const DAY = 'builtin:day'

/** A scenario of the document's own that sends one piece of work and nothing else: it has no load. Returns its id. */
function onePiece(): string {
  return docs().addScenario({ name: 'One ticket', load: 'one' })
}

/**
 * Puts a document on the stage, opens Simulate on it and takes the built-in stream "A working day" in hand, as
 * a person picks it in the strip: the view itself takes no scenario in hand.
 */
function open(doc: ArchDocument = line()): void {
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, showUI: true, sidePanel: 'design', toasts: [], selection: { nodeIds: [], edgeIds: [] } })
  docs().setDocument(doc)
  // A browser that remembers nothing of the view: the fold of the card and the dock's tab start as new.
  localStorage.removeItem('superglass.simulate')
  useSimulate.setState(initialSimulate())
  ui().setFactoryView('simulate')
  // The dock is kept for each view: this closes the one of the view that is open, which is Simulate's by now.
  ui().setDock({ open: false })
  pickScenario(DAY)
  // What the shell does when the view opens (lifecycle.ts): the runtime is told what the view plays and is
  // asked for its first run. The view's own `enter` does neither.
  useRun.getState().wantPart('load')
  useRun.getState().ensure()
  settle()
}

let stopSync = () => {}
let uninstall = () => {}

beforeAll(() => {
  stopSync = startStoreSync()
  registerCommands(splitDefs(factoryCommands()))
  registerViewCommands('simulate', simulateCommands())
  // As the app installs them: a greyed chord of the grammar says why when it is pressed.
  installViewChords(window)
  uninstall = installHotkeys(window)
})

afterAll(() => {
  uninstall()
  stopSync()
})

beforeEach(() => {
  vi.useFakeTimers()
  open()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the list', () => {
  it('is the table of 10.8 row by row, each with its id, its title and its chord, then what stays of the first version', () => {
    const listed = simulateCommands().map((def): [string, string, string?] => (def.keys ? [def.id, def.title, def.keys.join(' ')] : [def.id, def.title]))
    expect(listed.slice(0, TABLE.length)).toEqual(TABLE)
    expect(listed.slice(TABLE.length)).toEqual(KEPT)
    // And that is the order the registry has them in, which is the order of the menu and the palette.
    expect(
      allCommands()
        .map((command) => command.id)
        .filter((id) => id.startsWith('simulate.')),
    ).toEqual(IDS)
  })

  it('names every command simulate.<verb>, keeps to the six chords of a view and uses each once', () => {
    const taken = new Map<string, string>()
    for (const def of simulateCommands()) {
      expect(def.id, def.id).toMatch(/^simulate\.[a-z][A-Za-z]*(\.[a-z][A-Za-z]*)*$/)
      for (const key of def.keys ?? []) {
        const chord = canonicalChord(key)
        expect(VIEW_CHORDS, `${def.id}: ${key}`).toContain(chord)
        expect(taken.get(chord), `${chord} of ${def.id}`).toBeUndefined()
        taken.set(chord, def.id)
      }
    }
    // The grammar of 2.6: each of the six means in Simulate what it means in every view.
    expect(Object.fromEntries(taken)).toEqual({
      'Shift+6': 'simulate.whatIf.new',
      'Shift+8': 'simulate.whatIf.previous',
      'Shift+9': 'simulate.whatIf.next',
      'Shift+Y': 'simulate.bottleneck',
      'Shift+Z': 'simulate.try',
      'Shift+Q': 'simulate.here',
    })
    expect([...taken.keys()].sort()).toEqual([...VIEW_CHORDS].sort())
    // The registration itself refuses a list that breaks any of this.
    expect(() => registerViewCommands('simulate', simulateCommands())).not.toThrow()
  })

  it('shares no chord with any other command: Shift+5 and Shift+7 are the shared commands’ and none of this view’s', () => {
    expect(chordConflicts().filter((conflict) => conflict.ids.some((id) => id.startsWith('simulate.')))).toEqual([])
    for (const def of simulateCommands()) {
      for (const key of def.keys ?? []) expect(['Shift+5', 'Shift+7'], def.id).not.toContain(canonicalChord(key))
    }
    // What the first version had on a chord and keeps without one.
    for (const [id] of KEPT) expect(getCommand(id)?.keys ?? [], id).toEqual([])
    expect(getCommand('simulate.whatIf'), 'its two halves are simulate.here and simulate.whatIf.new').toBeUndefined()
  })

  it('has no command that repeats while its key is held, runs while typing, or is kept out of the palette', () => {
    for (const def of simulateCommands()) {
      expect(def.repeat, def.id).toBeFalsy()
      expect(def.allowInInputs, def.id).toBeFalsy()
      expect(def.hidden, def.id).toBeFalsy()
    }
    const before = whatIfsOf(openScenario()).length
    press('Shift+Z', document.body, { repeat: true })
    expect(whatIfsOf(openScenario()).length).toBe(before)
    press('Shift+Q', document.body, { repeat: true })
    expect(ui().selection.nodeIds).toEqual([])
    expect(useSimulate.getState().asked).toBeNull()
  })

  it('is in the group Factory and marked as the Simulate view’s own', () => {
    for (const id of IDS) {
      expect(getCommand(id)?.group, id).toBe('Factory')
      expect(commandMeta(id), id).toMatchObject({ only: 'factory', view: 'simulate' })
    }
  })
})

describe('outside the view', () => {
  it('disables every command in Build, Story and Observe, and each says where to go', () => {
    for (const view of ['build', 'story', 'observe'] as const) {
      ui().setFactoryView(view)
      for (const id of IDS) {
        expect(enabled(id), `${id} in ${view}`).toBe(false)
        expect(why(id), `${id} in ${view}`).toMatch(/^Go to Simulate first/)
      }
    }
  })

  it('disables every command in Basic, and each says which interface it belongs to', () => {
    ui().setAppMode('basic')
    for (const id of IDS) {
      expect(enabled(id), id).toBe(false)
      expect(why(id), id).toBe(FACTORY_ONLY)
    }
    ui().setAppMode('factory')
  })

  it('does nothing of this view’s for its chords there', () => {
    select(['review'])
    for (const view of ['build', 'story', 'observe'] as const) {
      ui().setFactoryView(view)
      const scenario = openScenario()
      const steps = docs().past.length
      const sim = useSimulate.getState()
      for (const chord of VIEW_CHORDS) press(chord)
      expect(openScenario(), view).toBe(scenario)
      expect(docs().past.length, view).toBe(steps)
      expect(useSimulate.getState(), view).toBe(sim)
      expect(ui().dock.simulate.open, view).toBe(false)
      expect(ui().selection.nodeIds, view).toEqual(['review'])
    }
  })
})

describe('in the view', () => {
  it('gives a reason, as an instruction, for every command that cannot run', () => {
    const states: Array<[name: string, set: () => void]> = [
      ['nothing selected, no what-if', () => {}],
      ['a shape selected', () => select(['review'])],
      ['a note selected', () => select(['note'])],
      ['a connector selected', () => select([], ['e2'])],
      ['a what-if on the stage', () => (select(['review']), runCommand('simulate.here.more'))],
      ['compared with the factory as drawn', () => useRun.getState().compare('asDrawn')],
      ['the interface hidden', () => ui().setShowUI(false)],
      ['an empty diagram', () => open(createDocument('Empty'))],
    ]
    for (const [name, set] of states) {
      set()
      for (const id of IDS) {
        if (enabled(id)) continue
        const reason = why(id)
        expect(reason, `${id}, ${name}`).toBeTruthy()
        expect(reason, `${id}, ${name}`).not.toMatch(/^Go to Simulate/)
        expect(reason, `${id}, ${name}`).not.toMatch(/\.$/)
      }
    }
  })

  it('runs with no reason at all where nothing stands in the way', () => {
    for (const id of ['simulate.here', 'simulate.bottleneck', 'simulate.whatIf.new', 'simulate.whatIf.previous', 'simulate.whatIf.next', 'simulate.try', 'simulate.whatIf.none', 'simulate.shapes', 'simulate.card', 'simulate.copy', 'simulate.push', 'simulate.results.next']) {
      expect(enabled(id), id).toBe(true)
    }
  })
})

describe('Try a change here (Shift+Q)', () => {
  it('asks the card for its numbers with something selected, and leaves the card folded as it is', () => {
    // The short form holds the numbers of the selection too: unfolding it in a low window hid the verdict.
    for (const folded of [true, false]) {
      useSimulate.getState().foldCard(folded)
      select(['review'])
      press('Shift+Q')
      expect(useSimulate.getState().asked).toMatchObject({ what: 'here' })
      expect(useSimulate.getState().cardFolded).toBe(folded)
      const { tick } = useSimulate.getState().asked!
      select(['agent', 'review'])
      press('Shift+Q')
      expect(useSimulate.getState().asked).toEqual({ what: 'here', tick: tick + 1 })
      expect(useSimulate.getState().cardFolded).toBe(folded)
      expect(ui().selection).toEqual({ nodeIds: ['agent', 'review'], edgeIds: [] })
      expect(said()).toEqual([])
    }
  })

  it('says what to select where the card has no number for the selection, on its key too', () => {
    // A note takes no part in a run; the hand-off from the agent to the reviewer is the only way on, so it has no share to change.
    const none = 'Select a shape or a connector that has a number to change'
    for (const [nodeIds, edgeIds] of [[['note'], []], [[], ['e2']]] as Array<[string[], string[]]>) {
      useUI.setState({ toasts: [] })
      select(nodeIds, edgeIds)
      expect(enabled('simulate.here'), `${nodeIds}${edgeIds}`).toBe(false)
      expect(why('simulate.here')).toBe(none)
      press('Shift+Q')
      expect(useSimulate.getState().asked).toBeNull()
      expect(said()).toEqual([`${none}.`])
      expect(ui().selection).toEqual({ nodeIds, edgeIds })
    }
    // Several that share no number: a shape and a connector, a shape and a note.
    for (const [nodeIds, edgeIds] of [[['review'], ['e2']], [['review', 'note'], []]] as Array<[string[], string[]]>) {
      select(nodeIds, edgeIds)
      expect(enabled('simulate.here')).toBe(false)
      expect(why('simulate.here')).toBe('Select shapes or connectors that share a number to change')
    }
  })

  it('says to send a stream first while the scenario has no load: its card has no numbers', () => {
    pickScenario(onePiece())
    settle()
    for (const nodeIds of [['review'], []]) {
      useUI.setState({ toasts: [] })
      select(nodeIds)
      expect(enabled('simulate.here')).toBe(false)
      expect(why('simulate.here')).toBe(KEEP_ARRIVING_FIRST)
      press('Shift+Q')
      expect(useSimulate.getState().asked).toBeNull()
      expect(said()).toEqual([`${KEEP_ARRIVING_FIRST}.`])
      // With nothing selected no shape is selected either: there is nothing on the card to go to.
      expect(ui().selection.nodeIds).toEqual(nodeIds)
    }
    // "Keep work arriving for the whole run" gives the scenario a load, and the numbers are there again.
    runCommand('simulate.load.stream')
    settle()
    select(['review'])
    expect(enabled('simulate.here')).toBe(true)
  })

  it('selects the shape to change first when nothing is selected, then asks the card', () => {
    const fold = useSimulate.getState().cardFolded
    press('Shift+Q')
    expect(ui().selection.nodeIds).toHaveLength(1)
    expect(useSimulate.getState().asked).toMatchObject({ what: 'here' })
    expect(useSimulate.getState().cardFolded).toBe(fold)
    // It is where "Go to where work waits most" goes first.
    const went = ui().selection.nodeIds
    select([])
    press('Shift+Y')
    expect(ui().selection.nodeIds).toEqual(went)
  })

  it('asks nothing of the card where no shape waits to be changed, and says why', () => {
    open(createDocument('Empty'))
    press('Shift+Q')
    expect(ui().selection.nodeIds).toEqual([])
    expect(useSimulate.getState().asked).toBeNull()
    expect(said()).toEqual(['Nothing waits anywhere in this run.'])
    // What the person selects next in the diagram they are in is theirs: the card is not asked for it.
    select(['somewhere'])
    expect(useSimulate.getState().asked).toBeNull()
  })

  it('with the shape to change inside another shape: opens that diagram, selects it there, and asks the card then', async () => {
    // Tickets every 10 min go through the agent, and the tool call inside it takes 15: the line stands in there.
    open(
      factoryDoc(
        [
          { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 600, makes: 'task' },
          { id: 'door', label: 'Coding agent', by: 'agent', inside: 'in' },
          { id: 'merge', label: 'Merge', takes: 5 },
        ],
        [
          { id: 'e1', from: 'src', to: 'door' },
          { id: 'e2', from: 'door', to: 'merge' },
        ],
        {
          in: {
            shapes: [
              { id: 'start', label: 'Start', role: 'source', by: 'system', makes: 'task' },
              { id: 'build', label: 'Tool call', workers: 1, takes: 900 },
            ],
            connectors: [{ id: 'i1', from: 'start', to: 'build' }],
          },
        },
      ),
    )
    // The way into another diagram is the app's own move and takes real time.
    vi.useRealTimers()
    press('Shift+Q')
    // Not yet: the shape is selected once its diagram is open.
    expect(ui().selection.nodeIds).toEqual([])
    expect(useSimulate.getState().asked).toBeNull()
    for (let tries = 0; tries < 600 && useSimulate.getState().asked === null; tries++) await new Promise((resolve) => setTimeout(resolve, 10))
    expect(docs().doc.openDiagramId).toBe('in')
    expect(ui().selection.nodeIds).toEqual(['build'])
    expect(useSimulate.getState().asked).toMatchObject({ what: 'here' })
    expect(said()).toEqual(['Tool call is inside Coding agent.'])
  })

  it('waits for the interface while it is hidden: the card is put away with it', () => {
    ui().setShowUI(false)
    select(['review'])
    press('Shift+Q')
    expect(useSimulate.getState().asked).toBeNull()
    expect(why('simulate.here')).toMatch(/^Show the interface first/)
    for (const id of ['simulate.whatIf.new', 'simulate.results.next', 'simulate.compare.with', 'simulate.card', 'simulate.whatIf.rename']) {
      expect(enabled(id), id).toBe(false)
      expect(why(id), id).toMatch(/^Show the interface first/)
    }
  })
})

describe('What if… (Shift+6)', () => {
  /** A stand-in for a button of another file's: what the command looks for on the page. */
  const button = (mark: (el: HTMLButtonElement) => void): HTMLButtonElement & { clicks: number } => {
    const el = Object.assign(document.createElement('button'), { clicks: 0 })
    mark(el)
    el.addEventListener('click', () => el.clicks++)
    document.body.append(el)
    return el
  }
  let made: HTMLElement[] = []
  afterEach(() => {
    for (const el of made) el.remove()
    made = []
  })

  it('asks the card for the list while the card has its button for it on the screen', () => {
    const plus = button((el) => (el.className = 'sim-panel-plus'))
    const atCard = button((el) => el.setAttribute('data-sim-whatifs', ''))
    made.push(plus, atCard)
    press('Shift+6')
    vi.advanceTimersByTime(1)
    expect(useSimulate.getState().asked).toMatchObject({ what: 'whatIfs' })
    // The card opens it: the tab stays as the person had it and its "+" is not pressed.
    expect(ui().sidePanel).toBe('design')
    expect(plus.clicks).toBe(0)
    // Nothing is made by the asking: "An empty what-if" is the list's first row.
    expect(whatIfsOf(openScenario())).toEqual([])
    select(['review'])
    press('Shift+6')
    expect(useSimulate.getState().asked).toMatchObject({ what: 'whatIfs', tick: 2 })
  })

  it('shows the Simulate tab and opens its “+” while the card has no such button', () => {
    const plus = button((el) => (el.className = 'sim-panel-plus'))
    made.push(plus)
    expect(ui().sidePanel).toBe('design')
    press('Shift+6')
    expect(ui().sidePanel).toBe('view')
    // After the event that asked: a palette or a menu that ran the command is still closing.
    expect(plus.clicks).toBe(0)
    vi.advanceTimersByTime(1)
    expect(plus.clicks).toBe(1)
    expect(useSimulate.getState().asked).toBeNull()
    // A list that is open already is not closed by asking again.
    plus.setAttribute('aria-expanded', 'true')
    press('Shift+6')
    vi.advanceTimersByTime(1)
    expect(plus.clicks).toBe(1)
  })

  it('says to draw a factory first where there is nothing to simulate: neither the card nor the tab has a “+” there', () => {
    const cases: Array<[doc: ArchDocument, reason: string]> = [
      [createDocument('Empty'), 'Draw a factory first'],
      [factoryDoc([{ id: 'note', label: 'A note', role: 'none' }], []), 'Draw a shape that takes part in a run first'],
    ]
    for (const [doc, reason] of cases) {
      open(doc)
      expect(enabled('simulate.whatIf.new'), reason).toBe(false)
      expect(why('simulate.whatIf.new')).toBe(reason)
      press('Shift+6')
      vi.advanceTimersByTime(1)
      expect(said()).toEqual([`${reason}.`])
      expect(ui().sidePanel).toBe('design')
      expect(useSimulate.getState().asked).toBeNull()
    }
  })

  it('makes nothing by itself, and waits for the interface while it is hidden', () => {
    press('Shift+6')
    vi.advanceTimersByTime(1)
    expect(whatIfsOf(openScenario())).toEqual([])
    ui().setShowUI(false)
    ui().setSidePanel('design')
    press('Shift+6')
    expect(ui().sidePanel).toBe('design')
    expect(enabled('simulate.whatIf.new')).toBe(false)
    expect(why('simulate.whatIf.new')).toMatch(/^Show the interface first/)
  })
})

describe('Try the card’s first suggestion (Shift+Z)', () => {
  /** A line where the reviewer cannot keep up: four tickets an hour arrive, and one at once takes 20 minutes each. */
  const behind = (): ArchDocument =>
    factoryDoc(
      [
        { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 900, makes: 'task' },
        { id: 'review', label: 'Reviewer', by: 'person', workers: 1, takes: 1200, hours: 'always' },
        { id: 'merge', label: 'Merge', workers: 0, takes: 0 },
      ],
      [
        { id: 'e1', from: 'src', to: 'review' },
        { id: 'e2', from: 'review', to: 'merge' },
      ],
    )

  it('makes the what-if of the card’s first “Try” and puts it on the stage, in one undo step', () => {
    open(behind())
    const steps = docs().past.length
    press('Shift+Z')
    expect(onStage()?.changes).toEqual([{ target: { node: 'review' }, set: { workers: 2 } }])
    expect(onStage()?.name).toBe('Reviewer: 2 at once')
    expect(whatIfsOf(openScenario())).toHaveLength(1)
    expect(drawn('review').workers).toBe(1)
    // The built-in scenario is copied into the document and the what-if is made in the same step.
    expect(docs().past.length).toBe(steps + 1)
    expect(said()).toEqual([])
  })

  it('says so when the card offers nothing to try, and makes nothing', () => {
    open(nested())
    select(['merge'])
    press('Shift+Z')
    expect(said()).toEqual(['Nothing to try: the run keeps up with room to spare.'])
    expect(whatIfsOf(openScenario())).toEqual([])
    expect(enabled('simulate.try')).toBe(true)
  })

  it('offers nothing of a scenario with no load, as the card offers nothing there: the lead’s own wait is not something to try', () => {
    // One ticket reaches the reviewer after ten hours with the agent: on a Monday evening, and the reviewer keeps office hours.
    open(
      factoryDoc(
        [
          { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 900, makes: 'task' },
          { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 36_000, hours: 'always' },
          { id: 'review', label: 'Reviewer', by: 'person', workers: 1, takes: 1200, hours: 'office' },
          { id: 'merge', label: 'Merge', workers: 0, takes: 0 },
        ],
        [
          { id: 'e1', from: 'src', to: 'agent' },
          { id: 'e2', from: 'agent', to: 'review' },
          { id: 'e3', from: 'review', to: 'merge' },
        ],
      ),
    )
    pickScenario(onePiece())
    settle()
    const { run } = useRun.getState()
    expect(run?.totals.started).toBe(1)
    // Read as a load, that wait would be something to try: the card of a scenario with no load shows none of it.
    const asALoad = thingsToTry(run!, factoryGraph(), { scenario: openScenario(), whatIf: null })
    expect(asALoad.map((one) => one.label)).toEqual(['Try: works all hours'])
    expect(scorecard({ run: run!, graph: factoryGraph(), scenario: openScenario(), whatIf: null, compared: null, problems: [] }).tries).toEqual([])
    // The one piece of work was done. With no load nothing queues and there is nothing to keep up with: the
    // command says only that there is nothing to try.
    expect(verdict(run!, factoryGraph(), runReader()!).kind).toBe('allDone')
    press('Shift+Z')
    expect(said()).toEqual(['Nothing to try here.'])
    expect(whatIfsOf(openScenario())).toEqual([])
    expect(onStage()).toBeNull()
  })

  it('says that the run keeps up where a load of listed work was all done and the card offers nothing', () => {
    // Three at once through a step with no limit: nothing waits, all three are done.
    open(
      factoryDoc(
        [
          { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 900, makes: 'task' },
          { id: 'merge', label: 'Merge', workers: 0, takes: 60 },
        ],
        [{ id: 'e1', from: 'src', to: 'merge' }],
      ),
    )
    pickScenario(docs().addScenario({ name: 'Three at once', load: 'one', starts: [{ at: { node: 'src' }, when: 0, count: 3 }] }))
    settle()
    const { run } = useRun.getState()
    expect(run?.totals.done).toBe(3)
    expect(verdict(run!, factoryGraph(), runReader()!).kind).toBe('allDone')
    expect(thingsToTry(run!, factoryGraph(), { scenario: openScenario(), whatIf: null })).toEqual([])
    press('Shift+Z')
    expect(said()).toEqual(['Nothing to try: the run keeps up with room to spare.'])
  })

  it('says only that there is nothing to try where the run does not keep up: a run that stops moving', () => {
    // Twelve at once go down two lanes and are joined again; the second lane is closed, so its parts never come.
    open(
      factoryDoc(
        [
          { id: 'src', label: 'Source', role: 'source', by: 'system', makes: 'task', sends: 'all' },
          { id: 'b', label: 'Lane B', by: 'agent', takes: 60 },
          { id: 'c', label: 'Lane C', by: 'agent', takes: 60, hours: 'closed' },
          { id: 'join', label: 'Join', by: 'code', joins: true },
          { id: 'end', label: 'End', by: 'system' },
        ],
        [
          { id: 'e1', from: 'src', to: 'b' },
          { id: 'e2', from: 'src', to: 'c' },
          { id: 'e3', from: 'b', to: 'join' },
          { id: 'e4', from: 'c', to: 'join' },
          { id: 'e5', from: 'join', to: 'end' },
        ],
      ),
    )
    pickScenario(docs().addScenario({ name: 'Twelve at once', load: 'one', starts: [{ at: { node: 'src' }, when: 0, count: 12 }] }))
    settle()
    const { run } = useRun.getState()
    expect(run?.stopped).toBe('stalled')
    expect(verdict(run!, factoryGraph(), runReader()!).kind).toBe('stalled')
    expect(thingsToTry(run!, factoryGraph(), { scenario: openScenario(), whatIf: null })).toEqual([])
    press('Shift+Z')
    expect(said()).toEqual(['Nothing to try here.'])
    expect(whatIfsOf(openScenario())).toEqual([])
    expect(onStage()).toBeNull()
  })

  it('says the same of a scenario with no load whose one piece of work never ends', () => {
    // The reviewer never opens: the one ticket stands there for good.
    open(
      factoryDoc(
        [
          { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 900, makes: 'task' },
          { id: 'review', label: 'Reviewer', by: 'person', workers: 1, takes: 1200, hours: 'closed' },
          { id: 'merge', label: 'Merge', workers: 0, takes: 0 },
        ],
        [
          { id: 'e1', from: 'src', to: 'review' },
          { id: 'e2', from: 'review', to: 'merge' },
        ],
      ),
    )
    pickScenario(onePiece())
    settle()
    const { run } = useRun.getState()
    expect(run?.totals.done).toBe(0)
    expect(['keepsUp', 'littleToSpare', 'allDone']).not.toContain(verdict(run!, factoryGraph(), runReader()!).kind)
    press('Shift+Z')
    expect(said()).toEqual(['Nothing to try here.'])
    expect(whatIfsOf(openScenario())).toEqual([])
  })

  it('waits for a run while there is none', () => {
    useRun.setState({ run: null, status: 'none' })
    expect(enabled('simulate.try')).toBe(false)
    expect(why('simulate.try')).toMatch(/^There is no run yet\. Play the scenario first/)
  })
})

describe('the dock', () => {
  it('“Results: next tab” opens the dock on the tab it had, then goes round the tabs, and asks the dock to take the keyboard each time', () => {
    useSimulate.getState().setTab('overTime')
    expect(ui().dock.simulate.open).toBe(false)
    runCommand('simulate.results.next')
    expect(ui().dock.simulate.open).toBe(true)
    expect(useSimulate.getState().tab).toBe('overTime')
    expect(useSimulate.getState().asked).toMatchObject({ what: 'results', tick: 1 })
    runCommand('simulate.results.next')
    expect(useSimulate.getState().tab).toBe('shapes')
    expect(useSimulate.getState().asked).toMatchObject({ what: 'results', tick: 2 })
    runCommand('simulate.results.next')
    expect(useSimulate.getState().tab).toBe('overTime')
    expect(ui().dock.simulate.open).toBe(true)
  })

  it('“Show the shapes table” opens the dock on the table of shapes, showing the interface when it is hidden', () => {
    // The shell opens a dock only for a view that has one.
    const takeBack = registerFactoryView('simulate', { Dock: () => null })
    try {
      useSimulate.getState().setTab('overTime')
      ui().setShowUI(false)
      expect(enabled('simulate.shapes')).toBe(true)
      runCommand('simulate.shapes')
      expect(useSimulate.getState().tab).toBe('shapes')
      expect(ui().dock.simulate.open).toBe(true)
      expect(ui().showUI).toBe(true)
      // Open already: it stays open, on the table.
      runCommand('simulate.shapes')
      expect(ui().dock.simulate.open).toBe(true)
      expect(useSimulate.getState().tab).toBe('shapes')
    } finally {
      takeBack()
    }
  })
})

describe('the numbers of what is selected', () => {
  it('asks for a shape first', () => {
    for (const id of ['simulate.here.more', 'simulate.here.fewer', 'simulate.here.slower', 'simulate.here.faster', 'simulate.here.skip']) {
      expect(enabled(id), id).toBe(false)
      expect(why(id), id).toBe('Select a shape first')
    }
    expect(why('simulate.here.reset')).toBe('Select a shape or a connector first')
    // A connector is no shape, and a note takes no part.
    select([], ['e2'])
    expect(why('simulate.here.more')).toBe('Select a shape first')
    select(['note'])
    expect(enabled('simulate.here.more')).toBe(false)
  })

  it('makes a what-if with one more at once, changes the number it holds, and goes no lower than one', () => {
    select(['review'])
    expect(enabled('simulate.here.fewer')).toBe(false)
    expect(why('simulate.here.fewer')).toBe('Select a shape that works on more than one at once')
    runCommand('simulate.here.more')
    expect(whatIfsOf(openScenario())).toHaveLength(1)
    expect(onStage()?.changes).toEqual([{ target: { node: 'review' }, set: { workers: 2 } }])
    expect(drawn('review').workers).toBe(1)
    runCommand('simulate.here.more')
    expect(whatIfsOf(openScenario())).toHaveLength(1)
    expect(now('review', 'workers')).toBe(3)
    runCommand('simulate.here.fewer')
    runCommand('simulate.here.fewer')
    expect(now('review', 'workers')).toBe(1)
    expect(enabled('simulate.here.fewer')).toBe(false)
  })

  it('leaves a shape with no limit alone, and changes each of several by its own number', () => {
    select(['merge'])
    expect(enabled('simulate.here.more')).toBe(false)
    expect(why('simulate.here.more')).toBe('Select a shape that works on a limited number at once')
    select(['agent', 'review', 'merge'])
    runCommand('simulate.here.more')
    runCommand('simulate.here.more')
    select(['review'])
    runCommand('simulate.here.fewer')
    select(['agent', 'review', 'merge'])
    runCommand('simulate.here.more')
    expect([now('agent', 'workers'), now('review', 'workers'), now('merge', 'workers')]).toEqual([4, 3, 0])
    // One undo step for each command, however many shapes it changed.
    const steps = docs().past.length
    runCommand('simulate.here.fewer')
    expect(docs().past.length).toBe(steps + 1)
  })

  it('doubles and halves the time a visit takes', () => {
    select(['review'])
    runCommand('simulate.here.slower')
    expect(now('review', 'takes')).toBe(2400)
    runCommand('simulate.here.faster')
    runCommand('simulate.here.faster')
    expect(now('review', 'takes')).toBe(600)
    expect(drawn('review').takes).toBe(1200)
    select(['merge'])
    expect(enabled('simulate.here.slower')).toBe(false)
    expect(why('simulate.here.faster')).toBe('Select a shape whose work takes time')
  })

  it('skips a shape where a person works, says so, and takes the skip out again', () => {
    select(['merge'])
    expect(enabled('simulate.here.skip')).toBe(false)
    expect(why('simulate.here.skip')).toBe('Select a shape where a person, an agent or a check works')
    select(['review'])
    expect(checked('simulate.here.skip')).toBe(false)
    runCommand('simulate.here.skip')
    expect(checked('simulate.here.skip')).toBe(true)
    expect(now('review', 'takes')).toBe(0)
    expect(now('review', 'by')).toBe('code')
    runCommand('simulate.here.skip')
    expect(checked('simulate.here.skip')).toBe(false)
    expect(now('review', 'takes')).toBe(1200)
    expect(onStage()?.changes ?? []).toEqual([])
  })

  it('says where to go instead for a shape that runs the diagram inside it', () => {
    open(nested())
    select(['chief'])
    // How many may be inside at once is the shape's own; how long a visit takes and how it ends are the inside's.
    expect(enabled('simulate.here.more')).toBe(true)
    const inside = /^Chief of staff runs the diagram inside it\. Open it( \(.+\))? and select a shape in there$/
    for (const id of ['simulate.here.slower', 'simulate.here.faster', 'simulate.here.skip']) {
      expect(enabled(id), id).toBe(false)
      expect(why(id), id).toMatch(inside)
    }
    // A shape with no diagram inside keeps the reason that is about the shape itself.
    select(['merge'])
    expect(why('simulate.here.faster')).toBe('Select a shape whose work takes time')
    expect(why('simulate.here.skip')).toBe('Select a shape where a person, an agent or a check works')
  })

  it('takes the changes of what is selected out of the what-if that is shown', () => {
    select(['review'])
    expect(why('simulate.here.reset')).toBe('Show a what-if first')
    runCommand('simulate.here.more')
    select(['agent'])
    runCommand('simulate.here.slower')
    select(['merge'])
    expect(enabled('simulate.here.reset')).toBe(false)
    expect(why('simulate.here.reset')).toBe('Select a shape or a connector that the what-if that is shown changes')
    select(['review', 'merge'])
    expect(enabled('simulate.here.reset')).toBe(true)
    runCommand('simulate.here.reset')
    expect(onStage()?.changes).toEqual([{ target: { node: 'agent' }, set: { takes: 1800 } }])
  })
})

describe('the what-if that is shown', () => {
  it('asks for one first', () => {
    for (const id of ['simulate.whatIf.rename', 'simulate.whatIf.duplicate', 'simulate.whatIf.delete', 'simulate.whatIf.adopt', 'simulate.whatIf.keep']) {
      expect(enabled(id), id).toBe(false)
      expect(why(id), id).toBe('Show a what-if first')
    }
    expect(checked('simulate.whatIf.none')).toBe(true)
  })

  it('keeps Shift+8 and Shift+9 while there is no what-if to step through, and says so', () => {
    // They run and say why nothing moved. The plain digits are 8 (follow a piece of work) and 9 (the next lens):
    // neither is heard.
    const shown = ui().lens.simulate
    for (const chord of ['Shift+9', 'Shift+8']) {
      useUI.setState({ toasts: [] })
      press(chord)
      expect(said(), chord).toEqual(['This scenario has no what-if yet.'])
    }
    expect(enabled('simulate.whatIf.previous') && enabled('simulate.whatIf.next')).toBe(true)
    expect(ui().lens.simulate).toBe(shown)
    expect(useRun.getState().followCase).toBeNull()
    expect(onStage()).toBeNull()
    expect(whatIfsOf(openScenario())).toEqual([])
  })

  it('steps through the what-ifs and “No what-if” with Shift+8 and Shift+9', () => {
    runCommand('simulate.push')
    select(['review'])
    runCommand('simulate.whatIf.none')
    runCommand('simulate.here.more')
    const [first, second] = whatIfsOf(openScenario())
    expect(first.name).toBe('Twice the work')
    expect(onStage()?.id).toBe(second.id)
    expect(checked('simulate.whatIf.none')).toBe(false)
    press('Shift+9')
    expect(onStage()).toBeNull()
    expect(checked('simulate.whatIf.none')).toBe(true)
    press('Shift+9')
    expect(onStage()?.id).toBe(first.id)
    press('Shift+8')
    press('Shift+8')
    expect(onStage()?.id).toBe(second.id)
  })

  it('renames it in the card, duplicates it and deletes it', () => {
    select(['review'])
    runCommand('simulate.here.more')
    runCommand('simulate.whatIf.rename')
    expect(useSimulate.getState().asked).toMatchObject({ what: 'name' })
    runCommand('simulate.whatIf.duplicate')
    const [made, copy] = whatIfsOf(openScenario())
    expect(onStage()?.id).toBe(copy.id)
    expect(copy.changes).toEqual(made.changes)
    runCommand('simulate.whatIf.delete')
    expect(whatIfsOf(openScenario()).map((whatIf) => whatIf.id)).toEqual([made.id])
    expect(onStage()).toBeNull()
  })

  it('writes the what-if into the drawing: the drawing is changed and the what-if is gone', () => {
    select(['review'])
    runCommand('simulate.here.more')
    runCommand('simulate.whatIf.adopt')
    expect(drawn('review').workers).toBe(2)
    expect(whatIfsOf(openScenario())).toEqual([])
    expect(onStage()).toBeNull()
  })

  it('says in the palette, as its second line, what writing a what-if into the drawing does', () => {
    expect(commandHint('simulate.whatIf.adopt')).toBe(WRITE_WHAT_IF_DOES)
  })

  it('is the first row the palette finds for the old title and for “apply”', () => {
    select(['review'])
    runCommand('simulate.here.more')
    const first = (query: string) => paletteRows(allCommands(), query).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))[0]
    for (const query of [...oldTitlesOf('simulate.whatIf.adopt'), 'apply']) expect(first(query), query).toBe('simulate.whatIf.adopt')
  })

  it('makes it part of the scenario: its changes are the scenario’s own', () => {
    select(['review'])
    runCommand('simulate.here.more')
    runCommand('simulate.whatIf.keep')
    expect(openScenario().changes).toEqual([{ target: { node: 'review' }, set: { workers: 2 } }])
    expect(whatIfsOf(openScenario())).toEqual([])
    expect(drawn('review').workers).toBe(1)
  })

})

describe('comparing', () => {
  it('cannot swap until two runs are compared, and then only with a run that can go on the stage', () => {
    expect(enabled('simulate.swap')).toBe(false)
    expect(why('simulate.swap')).toBe('Compare two runs first')
    useRun.getState().compare('asDrawn')
    expect(enabled('simulate.swap')).toBe(false)
    expect(why('simulate.swap')).toBe('Compare with a what-if or with “No what-if” first')
    useRun.getState().compare(null)
  })

  it('swaps the two runs from the palette: the what-if compared with goes on the stage', () => {
    runCommand('simulate.push')
    settle()
    const pushed = onStage()
    expect(pushed?.name).toBe('Twice the work')
    expect(useRun.getState().comparing?.what).toBe('noWhatIf')
    expect(enabled('simulate.swap')).toBe(true)
    runCommand('simulate.swap')
    expect(onStage()).toBeNull()
    expect(useRun.getState().comparing).toMatchObject({ what: 'whatIf', whatIf: pushed?.id })
  })

  it('shows the Simulate tab and asks for its “Compared with” list', () => {
    expect(ui().sidePanel).toBe('design')
    runCommand('simulate.compare.with')
    expect(ui().sidePanel).toBe('view')
    expect(useSimulate.getState().asked).toMatchObject({ what: 'compare' })
  })
})

describe('the load', () => {
  it('says which way work arrives and switches it for the scenario in hand', () => {
    expect(checked('simulate.load.stream')).toBe(true)
    expect(checked('simulate.load.listed')).toBe(false)
    runCommand('simulate.load.listed')
    expect(openScenario().load).toBe('one')
    expect(checked('simulate.load.listed')).toBe(true)
    // The built-in scenario was copied into the document, once.
    expect(factoryOf(docs().doc).scenarios).toHaveLength(1)
    runCommand('simulate.load.stream')
    expect(openScenario().load).toBe('stream')
    expect(factoryOf(docs().doc).scenarios).toHaveLength(1)
  })

  it('sets how long the scenario runs, and says which length is in use', () => {
    expect(checked('simulate.length.day')).toBe(true)
    runCommand('simulate.length.week')
    expect(openScenario().clock.lasts).toBe(5 * 86_400)
    expect(openScenario().name).toBe('A working week')
    expect(checked('simulate.length.week')).toBe(true)
    expect(checked('simulate.length.day')).toBe(false)
    runCommand('simulate.length.month')
    expect(openScenario().clock.lasts).toBe(30 * 86_400)
  })

  it('runs until the work is done only when what is listed is all that arrives', () => {
    expect(enabled('simulate.length.untilDone')).toBe(false)
    expect(why('simulate.length.untilDone')).toBe('Send only the work this scenario lists first')
    runCommand('simulate.load.listed')
    expect(enabled('simulate.length.untilDone')).toBe(true)
    runCommand('simulate.length.untilDone')
    expect(checked('simulate.length.untilDone')).toBe(true)
  })

  it('ticks the length the run has, as the panel says it: a stream left “until the work is done” runs for a working day', () => {
    runCommand('simulate.load.listed')
    runCommand('simulate.length.untilDone')
    runCommand('simulate.load.stream')
    expect(openScenario().load).toBe('stream')
    expect(enabled('simulate.length.untilDone')).toBe(false)
    expect(checked('simulate.length.untilDone')).toBe(false)
    expect(checked('simulate.length.day')).toBe(true)
    expect(LENGTH_IDS.filter((id) => checked(`simulate.length.${id}`))).toEqual(['day'])
  })

  it('cannot push a scenario that sends only what is listed, and says to send a stream first', () => {
    expect(enabled('simulate.push')).toBe(true)
    for (const listed of [() => runCommand('simulate.load.listed'), () => pickScenario(onePiece())]) {
      listed()
      expect(openScenario().load).toBe('one')
      expect(enabled('simulate.push')).toBe(false)
      expect(why('simulate.push')).toBe(KEEP_ARRIVING_FIRST)
      expect(runCommand('simulate.push')).toBe(false)
      expect(whatIfsOf(openScenario())).toEqual([])
      expect(said()).toEqual([])
    }
    // "Keep work arriving for the whole run" gives the same scenario a load, and then it can be pushed.
    const { id } = openScenario()
    runCommand('simulate.load.stream')
    expect(openScenario().id).toBe(id)
    expect(enabled('simulate.push')).toBe(true)
    runCommand('simulate.push')
    expect(whatIfsOf(openScenario()).map((whatIf) => whatIf.name)).toEqual(['Twice the work'])
  })

  it('doubles the work of what is on the stage: twice from “No what-if”, again twice that, and twice once more from “No what-if”', () => {
    runCommand('simulate.push')
    const twice = onStage()
    expect(twice?.name).toBe('Twice the work')
    // Row 7 of the owner's list: with a what-if of twice the work there already, the first press gave four times the work.
    runCommand('simulate.whatIf.none')
    runCommand('simulate.push')
    expect([onStage()?.id, onStage()?.name]).toEqual([twice?.id, 'Twice the work'])
    runCommand('simulate.push')
    expect([onStage()?.id, onStage()?.name]).toEqual([twice?.id, '4 times the work'])
    runCommand('simulate.whatIf.none')
    runCommand('simulate.push')
    expect(onStage()?.name).toBe('Twice the work')
    expect(whatIfsOf(openScenario()).map((whatIf) => whatIf.name)).toEqual(['4 times the work', 'Twice the work'])
    expect(said()).toEqual([])
  })

  it('has no chord for pushing any more: Shift+7 is the shared command’s and makes no what-if here', () => {
    press('Shift+7')
    expect(whatIfsOf(openScenario())).toEqual([])
    expect(onStage()).toBeNull()
  })
})

describe('opening and closing the view', () => {
  afterEach(() => leave())

  it('shows the Simulate tab the first time, and after that leaves the tab the person chose', () => {
    expect(ui().sidePanel).toBe('design')
    enter()
    expect(ui().sidePanel).toBe('view')
    ui().setSidePanel('design')
    leave()
    enter()
    expect(ui().sidePanel).toBe('design')
  })

  it('puts the person’s tab back when another view changed it on the way', () => {
    enter()
    ui().setSidePanel('design')
    leave()
    // Story and Observe show their own tab the first time they open: back here that would be Simulate's.
    ui().setSidePanel('view')
    enter()
    expect(ui().sidePanel).toBe('design')
    ui().setSidePanel('agent')
    leave()
    ui().setSidePanel('view')
    enter()
    expect(ui().sidePanel).toBe('agent')
    // Build has no tab of its own and shows Design: the Simulate tab the person left showing is back.
    ui().setSidePanel('view')
    leave()
    ui().setSidePanel('design')
    enter()
    expect(ui().sidePanel).toBe('view')
    leave()
    enter()
    expect(ui().sidePanel).toBe('view')
  })

  it('never takes the agent’s chat away', () => {
    enter()
    ui().setSidePanel('view')
    leave()
    // In another view the person opened the agent's chat, or the agent brought them here: they go on reading it.
    ui().setSidePanel('agent')
    enter()
    expect(ui().sidePanel).toBe('agent')
  })

  it('keeps the scenario in hand, also one with no load, asks for no run and never opens the dock', () => {
    const ensure = vi.spyOn(useRun.getState(), 'ensure')
    const rerun = vi.spyOn(useRun.getState(), 'rerun')
    const wantPart = vi.spyOn(useRun.getState(), 'wantPart')
    const setPart = vi.spyOn(useRun.getState(), 'setPart')
    try {
      for (const id of [onePiece(), DAY]) {
        pickScenario(id)
        enter()
        expect(openScenario().id).toBe(id)
        expect(ui().scenarioId).toBe(id)
        expect(ui().dock.simulate.open).toBe(false)
        leave()
      }
      // The lifecycle says what the view plays and asks for its first run: `enter` does neither.
      for (const spy of [ensure, rerun, wantPart, setPart]) expect(spy).not.toHaveBeenCalled()
    } finally {
      for (const spy of [ensure, rerun, wantPart, setPart]) spy.mockRestore()
    }
    // So does a document that is opened while the view is open: its scenario stays in hand, and nothing is written to it.
    enter()
    docs().setDocument(nested())
    settle()
    expect(openScenario().id).toBe(DAY)
    expect(factoryOf(docs().doc).scenarios).toEqual([])
  })

  it('leaves the dock to the shell, which starts it from what the view registers: closed, and at the height it has', () => {
    const takeBack = registerFactoryView('simulate', { dock: { open: false, height: 160 } })
    try {
      for (const height of [240, 300]) {
        ui().setDock({ open: false, height })
        enter()
        expect(ui().dock.simulate).toEqual({ open: false, height })
        leave()
      }
      // The note the first version left in this browser of a height it had given is not written any more.
      localStorage.removeItem('superglass.simulate.dockStarted')
      enter()
      expect(localStorage.getItem('superglass.simulate.dockStarted')).toBeNull()
    } finally {
      takeBack()
    }
  })

  it('lets go of the spotlight when it closes', () => {
    enter()
    useRun.getState().setSpotlight({ nodes: ['review'], edges: [] })
    leave()
    expect(useRun.getState().spotlight).toBeNull()
  })
})

describe('what the view registers (10.10)', () => {
  it('plays the load, shows a run the moment it opens, and starts its dock closed and 240 px high', async () => {
    await import('./index')
    const parts = factoryViewParts('simulate')
    expect(parts.part).toBe('load')
    expect(parts.needsRun).toBe(true)
    expect(parts.dock?.open).toBe(false)
    expect(parts.dock?.height).toBe(240)
    for (const part of ['Panel', 'Dock', 'Card', 'Extras', 'enter', 'leave'] as const) expect(typeof parts[part], part).toBe('function')
    expect(parts.Extras).toBe(Extras)
    expect(parts.enter).toBe(enter)
    expect(parts.leave).toBe(leave)
    expect(parts.hint).toBe(hint)
    expect(parts.suggestions).toBe(suggestions)
  })

  it('offers the four suggestions of 12.4 in the Agent tab, word for word', async () => {
    const four = ['Where does work wait most, and why?', 'What if the work doubles?', 'What is one more reviewer worth?', 'What is the human review worth here?']
    expect(suggestions).toEqual(four)
    // What the Agent tab puts under its message box is what it reads from the registration: all four, in this order.
    await import('./index')
    expect(viewSuggestions('factory', factoryViewParts('simulate').suggestions)).toEqual(four)
    expect(viewSuggestions('basic', factoryViewParts('simulate').suggestions)).toEqual([])
  })
})

describe('the sentence for the status bar', () => {
  it('says what to do next while nothing is selected, with the two chords as the registry has them', () => {
    expect(shortcutLabel('simulate.here')).toBe(formatChord('Shift+Q'))
    expect(shortcutLabel('simulate.whatIf.new')).toBe(formatChord('Shift+6'))
    expect(hint()).toBe(`Select a shape and press ${formatChord('Shift+Q')} to try a change on it. ${formatChord('Shift+6')} lists what-ifs.`)
  })

  it('names no chord that would not work: with single-character shortcuts off it says what to do without them', () => {
    setSingleKeysEnabled(false)
    try {
      expect(hint()).toBe('Select a shape to try a change on it.')
    } finally {
      setSingleKeysEnabled(true)
    }
  })

  it('names the selected shape and its numbers as drawn', () => {
    // The two numbers the card's foot shows for it: the ones Build leads with.
    select(['review'])
    expect(hint()).toBe('Reviewer: 1 at once, takes 20 min.')
    select(['src'])
    expect(hint()).toBe('Tickets: starts work every 10 min.')
  })

  it('points at nothing the card does not have while the scenario has no load', () => {
    pickScenario(onePiece())
    settle()
    expect(hint()).toBe(`Choose “${KEEP_ARRIVING_TITLE}” to try a change on a shape. ${formatChord('Shift+6')} lists what-ifs.`)
    // A selected shape still says its numbers in force.
    select(['review'])
    expect(hint()).toBe('Reviewer: 1 at once, takes 20 min.')
  })

  it('says what the what-if on the stage changes there, with what is drawn', () => {
    select(['review'])
    runCommand('simulate.here.more')
    expect(hint()).toBe('Reviewer: 2 at once in this what-if (drawn: 1).')
    runCommand('simulate.here.slower')
    expect(hint()).toBe('Reviewer: 2 at once, takes 40 min in this what-if (drawn: 1, 20 min).')
    // A shape the what-if leaves alone says its drawn numbers.
    select(['agent'])
    expect(hint()).toMatch(/^Coding agent: 1 at once, takes 15 min\.$/)
    select(['review'])
    runCommand('simulate.whatIf.none')
    runCommand('simulate.here.skip')
    expect(hint()).toBe('Reviewer is skipped in this what-if.')
  })

  it('says a change of the scenario’s own as one of the scenario', () => {
    select(['review'])
    runCommand('simulate.here.more')
    runCommand('simulate.whatIf.keep')
    expect(hint()).toBe('Reviewer: 2 at once in this scenario (drawn: 1).')
  })

  it('has nothing to say of a note, of a hand-off that is the only way on, of several shapes or of an empty diagram', () => {
    select(['note'])
    expect(hint()).toBeNull()
    // The card says "Nothing to try here." of it: Build leads with no number for a hand-off that takes all the work.
    select([], ['e2'])
    expect(hint()).toBeNull()
    select(['agent', 'review'])
    expect(hint()).toBeNull()
    open(createDocument('Empty'))
    expect(hint()).toBeNull()
  })
})

describe('the scorecard', () => {
  it('opens in its short form, folds and unfolds by the store’s fold alone, and says which it is', () => {
    // Whatever the stage's height: the card opens short, and "unfolded" is only ever the person's choice.
    expect(useSimulate.getState().cardFolded).toBe(true)
    expect(checked('simulate.card')).toBe(false)
    runCommand('simulate.card')
    expect(useSimulate.getState().cardFolded).toBe(false)
    expect(checked('simulate.card')).toBe(true)
    runCommand('simulate.card')
    expect(useSimulate.getState().cardFolded).toBe(true)
    expect(checked('simulate.card')).toBe(false)
    runCommand('simulate.card')
    expect(useSimulate.getState().cardFolded).toBe(false)
  })

  it('copies the results as text and says so', async () => {
    const writeText = vi.fn(async (_text: string) => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    await getCommand('simulate.copy')!.run()
    expect(writeText).toHaveBeenCalledTimes(1)
    const text = writeText.mock.calls[0][0]
    // The pure half's words (10.9): the scenario and its load lead, then the what-if; the last line says it is a
    // simulation and with which luck.
    const lines = text.split('\n')
    expect(lines[0]).toMatch(/^Scenario: A working day, /)
    expect(lines[1]).toBe('No what-if')
    expect(lines[lines.length - 1]).toMatch(/^Simulated in Superglass, run \d+\./)
    expect(said()).toEqual(['Copied the results as text.'])
  })

  it('hands the results as text the bottleneck the runtime holds, with the load\'s record and never with the lead\'s', async () => {
    const writeText = vi.fn(async (_text: string) => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const copied = async (): Promise<string> => {
      await getCommand('simulate.copy')!.run()
      return writeText.mock.calls[writeText.mock.calls.length - 1][0]
    }
    const worthALook = (text: string): string[] => (text.split('\n\n').find((one) => one.startsWith('Worth a look:')) ?? '').split('\n').slice(1)
    const lines = (list: ReadonlyArray<{ say: string }>): string[] => list.map((one) => `- ${one.say}`)

    // No view has handed the runtime the rule that names a bottleneck: the list is as it always was.
    const run = useRun.getState().run!
    const others = findingsOf(run, factoryGraph(), runReader()!)
    expect(useRun.getState().constraint).toBeNull()
    expect(worthALook(await copied())).toEqual(lines(others))

    // As Bottleneck's folder hands it in when it loads; the runtime reads it in idle time after the record stands whole.
    const takeBack = registerConstraint((record, graph, reader) => constraintOf(record, graph, reader, verdict(record, graph, reader)))
    try {
      settle()
      const { constraint } = useRun.getState()
      expect(useRun.getState().run).toBe(run)
      // Which shape the rule names is the rule's to say: here only that one is named, and that the findings have more to say with it.
      expect(constraint?.none).toBeNull()
      const all = findingsOf(run, factoryGraph(), runReader()!, { constraint: constraint! })
      expect(all.slice(0, others.length)).toEqual(others)
      expect(all.length).toBeGreaterThan(others.length)
      expect(worthALook(await copied())).toEqual(lines(all))

      // The lead's record on the stage: the runtime still holds the bottleneck of the load it put aside, and
      // nothing about it is said of one piece of work.
      useRun.getState().setPart('lead')
      settle()
      expect(useRun.getState().run?.part).toBe('lead')
      expect(useRun.getState().constraint).toBe(constraint)
      const lead = await copied()
      for (const finding of all.slice(others.length)) expect(lead, finding.code).not.toContain(finding.say)
      expect(worthALook(lead)).toEqual(lines(findingsOf(useRun.getState().run!, factoryGraph(), runReader()!)))
    } finally {
      takeBack()
    }
    expect(useRun.getState().constraint).toBeNull()
  })

  it('says so when the browser will not copy', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(async () => Promise.reject(new Error('denied'))) } })
    await getCommand('simulate.copy')!.run()
    expect(said()).toEqual(['The results could not be copied: this browser does not let a page write to the clipboard.'])
  })

  it('waits for a run before it copies', () => {
    useRun.setState({ run: null, status: 'none' })
    expect(enabled('simulate.copy')).toBe(false)
    expect(why('simulate.copy')).toMatch(/^There is no run yet\. Play the scenario first/)
  })
})

describe('where work waits most (Shift+Y)', () => {
  it('selects that shape, and waits for a run while there is none', () => {
    press('Shift+Y')
    expect(ui().selection.nodeIds).toHaveLength(1)
    // It asks nothing of the card: Shift+Q does.
    expect(useSimulate.getState().asked).toBeNull()
    // An empty diagram has a run too, with nothing in it: the command says that nothing waits.
    open(createDocument('Empty'))
    expect(enabled('simulate.bottleneck')).toBe(true)
    press('Shift+Y')
    expect(said()).toEqual(['Nothing waits anywhere in this run.'])
    useRun.setState({ run: null, status: 'none' })
    expect(enabled('simulate.bottleneck')).toBe(false)
    expect(why('simulate.bottleneck')).toMatch(/^There is no run yet\. Play the scenario first/)
  })
})

describe('the two buttons in the playback bar', () => {
  let host: HTMLDivElement
  let root: Root

  const draw = () => {
    root = createRoot(host)
    act(() => root.render(createElement(Extras)))
  }
  const buttons = () => [...host.querySelectorAll('button')]
  const listIsOpen = () => buttons()[0].getAttribute('aria-expanded') === 'true'
  const rows = () => [...document.querySelectorAll<HTMLElement>('.k-menu__item')]
  /** The buttons answer after the event that asked. */
  const afterAsking = () => act(() => void vi.advanceTimersByTime(1))

  beforeEach(() => {
    host = document.createElement('div')
    document.body.append(host)
    draw()
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  it('are “What if”, which is a menu with the chord of “What if…” beside its name, and “Push it”, which has no chord', () => {
    expect(buttons().map((button) => button.getAttribute('aria-label'))).toEqual(['What if', PUSH_TITLE])
    expect(buttons()[0].getAttribute('aria-haspopup')).toBe('menu')
    expect(buttons()[0].getAttribute('aria-keyshortcuts')).toBe('Shift+6')
    expect(buttons()[1].hasAttribute('aria-keyshortcuts')).toBe(false)
    expect(listIsOpen()).toBe(false)
  })

  it('leave their list closed whatever is asked for: Shift+6 opens it at the card', () => {
    for (const what of ['whatIfs', 'here', 'results', 'name', 'compare'] as const) {
      act(() => useSimulate.getState().ask(what))
      afterAsking()
      expect(listIsOpen(), what).toBe(false)
    }
    act(() => void press('Shift+6'))
    afterAsking()
    expect(listIsOpen()).toBe(false)
  })

  it('list an empty what-if and the five ready-made ones, first and in order, each greyed one with its reason', () => {
    act(() => buttons()[0].click())
    expect(listIsOpen()).toBe(true)
    const labels = rows().map((row) => row.querySelector('.k-menu__label')?.textContent)
    expect(labels.slice(0, 6)).toEqual(['An empty what-if', 'Twice the work', 'A second reviewer', 'No human review', 'A slower model', 'Free their place while waiting for people'])
    // Opened as the keyboard opens a menu, its first row lit.
    expect(rows()[0].hasAttribute('data-active')).toBe(true)
    for (const row of rows().filter((one) => one.getAttribute('aria-disabled') === 'true')) {
      expect(row.querySelector('.k-menu__desc')?.textContent, row.textContent ?? '').toBeTruthy()
    }
  })

  it('make the what-if a row of the list names, and put it on the stage', () => {
    act(() => buttons()[0].click())
    const twice = rows().find((row) => row.querySelector('.k-menu__label')?.textContent === 'Twice the work')
    expect(twice?.getAttribute('aria-disabled')).not.toBe('true')
    act(() => twice?.click())
    expect(onStage()?.name).toBe('Twice the work')
    expect(now('src', 'every')).toBe(300)
    expect(drawn('src').every).toBe(600)
  })

  it('lead the list with the way to the card’s numbers when something is selected', () => {
    act(() => select(['review']))
    act(() => buttons()[0].click())
    const labels = rows().map((row) => row.querySelector('.k-menu__label')?.textContent)
    expect(labels[0]).toBe('Change its numbers on the card')
    expect(labels[1]).toBe('An empty what-if')
    // The row runs "Try a change here" and shows that command's chord.
    expect(rows()[0].getAttribute('aria-keyshortcuts')).toBe('Shift+Q')
    act(() => rows()[0].click())
    expect(useSimulate.getState().asked).toMatchObject({ what: 'here' })
    act(() => select(['review', 'agent']))
    act(() => buttons()[0].click())
    expect(rows()[0].querySelector('.k-menu__label')?.textContent).toBe('Change their numbers on the card')
  })

  it('push the load from the button', () => {
    act(() => buttons()[1].click())
    expect(whatIfsOf(openScenario()).map((whatIf) => whatIf.name)).toEqual(['Twice the work'])
  })

  it('grey “Push it” while the scenario sends only what is listed, within reach of the keyboard, and say what to do first', () => {
    const push = () => buttons()[1]
    expect(push().hasAttribute('aria-disabled')).toBe(false)
    expect(push().style.opacity).toBe('')
    act(() => pickScenario(onePiece()))
    // Greyed for a person and for a screen reader, but not disabled for the browser: the bar's arrow keys stop on
    // it, and its tooltip is then in reach of the keyboard.
    expect(push().disabled).toBe(false)
    expect(push().getAttribute('aria-disabled')).toBe('true')
    expect(push().style.opacity).toBe('0.45')
    // The kit's tooltip says the button's name: a greyed one says why there.
    expect(push().getAttribute('aria-label')).toBe(`${PUSH_TITLE}. ${KEEP_ARRIVING_FIRST}`)
    // Pressed all the same, it says why and makes nothing.
    act(() => push().click())
    expect(said()).toEqual([`${KEEP_ARRIVING_FIRST}.`])
    expect(whatIfsOf(openScenario())).toEqual([])
    act(() => pickScenario(DAY))
    expect(push().disabled).toBe(false)
    expect(push().hasAttribute('aria-disabled')).toBe(false)
    expect(push().style.opacity).toBe('')
    expect(push().getAttribute('aria-label')).toBe(PUSH_TITLE)
  })

  it('grey the row for a selection the card has no number for, with the reason under it', () => {
    act(() => select(['note']))
    act(() => buttons()[0].click())
    expect(rows()[0].querySelector('.k-menu__label')?.textContent).toBe('Change its numbers on the card')
    expect(rows()[0].getAttribute('aria-disabled')).toBe('true')
    expect(rows()[0].querySelector('.k-menu__desc')?.textContent).toBe('Select a shape or a connector that has a number to change')
  })
})

describe('the card’s foot and “Try a change here”', () => {
  let host: HTMLDivElement
  let root: Root

  /** A line with one of everything the foot knows: a source, shapes that work, a call, two ways on, a relation, a note. */
  const mixed = (): ArchDocument =>
    factoryDoc(
      [
        { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 600, makes: 'task' },
        { id: 'triage', label: 'Triage', by: 'agent', workers: 1, takes: 60 },
        { id: 'model', label: 'Model', by: 'system', workers: 8, takes: 6 },
        { id: 'fast', label: 'Fast lane', by: 'agent', workers: 1, takes: 300 },
        { id: 'slow', label: 'Reviewer', by: 'person', workers: 1, takes: 600 },
        { id: 'done', label: 'Merged', by: 'system' },
        { id: 'note', label: 'A note', role: 'none' },
      ],
      [
        { id: 'in', from: 'src', to: 'triage' },
        { id: 'ask', from: 'triage', to: 'model', role: 'call', times: 3 },
        { id: 'toFast', from: 'triage', to: 'fast' },
        { id: 'toSlow', from: 'triage', to: 'slow' },
        { id: 'fromFast', from: 'fast', to: 'done' },
        { id: 'fromSlow', from: 'slow', to: 'done' },
        { id: 'about', from: 'triage', to: 'note', role: 'link' },
      ],
    )

  /** What the card's foot holds for the cursor: a number, or the switch of a call. */
  const onCard = () => host.querySelector<HTMLElement>('.sim-card-numbers :is(input, [role="switch"])')

  beforeEach(() => {
    open(mixed())
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root.render(createElement(Card)))
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  it('agree on what has a number: the command can run exactly where the card holds one for the selection', () => {
    const selections: Array<[name: string, nodeIds: string[], edgeIds: string[], has: boolean]> = [
      ['a shape that works', ['fast'], [], true],
      ['a source', ['src'], [], true],
      ['a note', ['note'], [], false],
      ['a hand-off that is the only way on', [], ['in'], false],
      ['a hand-off that shares the work', [], ['toFast'], true],
      ['a call', [], ['ask'], true],
      ['a relation', [], ['about'], false],
      ['two shapes that work', ['fast', 'slow'], [], true],
      ['a shape and a note', ['fast', 'note'], [], false],
      ['a shape and a connector', ['fast'], ['toFast'], false],
    ]
    for (const [name, nodeIds, edgeIds, has] of selections) {
      act(() => select(nodeIds, edgeIds))
      expect(onCard() !== null, `the card, ${name}`).toBe(has)
      expect(enabled('simulate.here'), `the command, ${name}`).toBe(has)
      if (!has) expect(why('simulate.here'), name).toMatch(/^Select .+ to change$/)
    }
  })

  it('put the cursor in the card’s first number for the selection, for a shape and for a connector', () => {
    for (const [nodeIds, edgeIds] of [[['slow'], []], [[], ['toFast']], [[], ['ask']]] as Array<[string[], string[]]>) {
      act(() => select(nodeIds, edgeIds))
      act(() => void press('Shift+Q'))
      act(() => void vi.advanceTimersByTime(1))
      expect(document.activeElement, `${nodeIds}${edgeIds}`).toBe(onCard())
      expect(said()).toEqual([])
    }
  })

  it('say the numbers the card shows in the status bar, and nothing where it shows none', () => {
    act(() => select([], ['toFast']))
    expect(hint()).toBe('Triage to Fast lane: share 50%.')
    act(() => select([], ['ask']))
    expect(hint()).toMatch(/^Triage to Model: 3 /)
    for (const edge of ['in', 'about']) {
      act(() => select([], [edge]))
      expect(hint(), edge).toBeNull()
    }
  })

  it('have no numbers while the scenario has no load: the card is one sentence and keeping work arriving', () => {
    act(() => {
      pickScenario(onePiece())
      settle()
    })
    act(() => select(['slow']))
    expect(host.querySelector('.sim-card-numbers')).toBeNull()
    expect(host.querySelector('[data-offer="stream"]')).not.toBeNull()
    expect(enabled('simulate.here')).toBe(false)
    expect(why('simulate.here')).toBe(KEEP_ARRIVING_FIRST)
  })
})

describe('the two chords of the card, pressed (ai-factory-toc.md, T4.4 and check 12 of T12)', () => {
  it('where a bottleneck limits what gets done, Shift+Y selects the shape the row names as before, and Shift+Z tries the first thing for the bottleneck', () => {
    const doc = loadSample('review-bottleneck')
    const week = doc ? scenariosOf(doc).find((one) => one.name === 'One pull request in a busy week') : undefined
    const routine = (week?.whatIfs ?? []).find((one) => one.name === 'Reviewer agents take the routine ones')
    expect(doc && week && routine).toBeTruthy()
    if (!doc || !week || !routine) return
    open(doc)
    pickScenario(week.id)
    settle()
    putOnStage(routine.id)
    // The run with it, whole: a week's record is worked out a slice at a time.
    for (let turn = 0; turn < 400 && (useRun.getState().status !== 'ready' || useRun.getState().run?.whatIf?.id !== routine.id); turn++) vi.advanceTimersByTime(50)
    expect(useRun.getState().run?.whatIf?.id).toBe(routine.id)
    const label = (nodeId: string) => docs().doc.nodes[nodeId]?.label
    const reviewers = Object.values(docs().doc.nodes).find((node) => node.label === 'Reviewers')?.id ?? ''

    // The titles and the chords are what they were.
    expect([getCommand('simulate.bottleneck')?.title, shortcutLabel('simulate.bottleneck')]).toEqual(['Go to where work waits most', formatChord('Shift+Y')])
    expect([getCommand('simulate.try')?.title, shortcutLabel('simulate.try')]).toEqual([TABLE.find(([id]) => id === 'simulate.try')?.[1], formatChord('Shift+Z')])

    press('Shift+Y')
    settle()
    expect(ui().selection.nodeIds.map(label)).toEqual(['Coding agents'])

    // The first thing offered is for Reviewers, where what gets done is set; in Simulate it joins the what-if on the stage (10.6).
    const steps = docs().past.length
    press('Shift+Z')
    expect(onStage()?.id).toBe(routine.id)
    expect(onStage()?.name).toBe('Reviewer agents take the routine ones')
    expect(onStage()?.changes.slice(routine.changes.length)).toEqual([{ target: { node: reviewers }, set: { hours: 'always' } }])
    expect(docs().past.length).toBe(steps + 1)
    expect(said()).toEqual([])
  })

  it('on a run that is too short to tell nothing waits and nothing is offered: each chord says so, and nothing is made', () => {
    // An agent of seven hours with no limit, and the built-in stream for a working day.
    open(
      factoryDoc(
        [
          { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 900, makes: 'task' },
          { id: 'agent', label: 'Coding agent', by: 'agent', workers: 0, takes: 7 * 3600, varies: 0 },
          { id: 'merge', label: 'Merge', workers: 0, takes: 0 },
        ],
        [
          { id: 'e1', from: 'src', to: 'agent' },
          { id: 'e2', from: 'agent', to: 'merge' },
        ],
      ),
    )
    const { run } = useRun.getState()
    const reader = runReader()
    expect(run && reader ? verdict(run, factoryGraph(), reader).kind : null).toBe('tooShort')
    press('Shift+Y')
    expect(ui().selection.nodeIds).toEqual([])
    expect(said()).toEqual(['Nothing waits anywhere in this run.'])
    press('Shift+Z')
    expect(said()).toEqual(['Nothing waits anywhere in this run.', 'Nothing to try here.'])
    expect(whatIfsOf(openScenario())).toEqual([])
    expect(onStage()).toBeNull()
  })
})

describe('the very first opening (a fresh copy of the view: “the first time” is its own memory)', () => {
  let openings = 0

  it('brings the view’s tab forward only in place of Design, and never takes the agent’s chat away', async () => {
    for (const [showing, then] of [['agent', 'agent'], ['design', 'view'], ['view', 'view']] as const) {
      // A fresh copy of the view's own module, taken by a query of its own: what it imports is what this file has.
      const fresh = (await import(/* @vite-ignore */ `./enter?opening=${++openings}`)) as typeof import('./enter')
      // The side panel on the screen with both parts of Design: a panel that is put away would answer for the tab.
      useUI.setState({ appMode: 'factory', factoryView: 'simulate', showUI: true, panels: { layers: true, inspector: true }, sidePanel: showing })
      fresh.enter()
      expect(ui().sidePanel, showing).toBe(then)
      fresh.leave()
    }
  })
})
