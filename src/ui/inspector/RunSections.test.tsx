// @vitest-environment jsdom
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, ID, Selection } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import { registerInspectorSections } from '../factory/slots'
import type { InspectorSections } from '../factory/slots'
import { Inspector } from '../Inspector'
import { forgetFolds } from './folds'
import { GRID_COLOUR, GRID_STYLE } from './GridLookRow'
import { DASHES, PATH } from './options'
import { RUN_PROPERTIES_TO_COME } from './RunSections'

/**
 * The properties panel in the AI factory interface: what it has in place of Basic's "Data flow" sections
 * (docs/design/ai-factory-core.md, 1.5 and 8.2), first in the panel, with the look after it under a title of its
 * own (section 11). Wired to the real stores and to the real slot registry, with sections of the
 * test's own standing in for the Build view's.
 */

function sample(): ArchDocument {
  const doc = createDocument('Run test')
  doc.settings.shapeTheme = 'classic'
  const layer = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId: layer, kind: 'box', x: 0, z: 0, label: 'Alpha' })
  doc.nodes.b = createNode({ id: 'b', layerId: layer, kind: 'box', x: 300, z: 0, label: 'Beta' })
  doc.nodes.c = createNode({ id: 'c', layerId: layer, kind: 'box', x: 600, z: 0, label: 'Gamma' })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
  doc.edges.bc = createEdge({ id: 'bc', source: 'b', target: 'c' })
  return doc
}

let host: HTMLDivElement
let root: Root
let stopSync: () => void
/** What the test registered, to be taken back when it is over. */
let takeBack: Array<() => void>

const select = (selection: Partial<Selection>) => act(() => useUI.getState().select(selection))
const panel = () => host.querySelector<HTMLElement>('[data-testid="inspector"]')!
/** The sections that apply to the selection (the others stay mounted, and are not displayed). */
const sections = () => [...panel().querySelectorAll<HTMLElement>('.k-section:not(.insp-off)')]
/** The panel's own sections by their titles. The fold "Decisions" stands among them in every state and is left out here: where it stands is held on this same panel by src/ui/decisions/DecisionsFold.test.tsx. */
const titles = () =>
  sections()
    .map((el) => el.querySelector('.k-section__title')?.textContent)
    .filter((title) => !title?.startsWith('Decisions ('))
const section = (title: string) => sections().find((el) => el.querySelector('.k-section__title')?.textContent === title)
/** How many times the displayed panel says that the run properties are to come. */
const toCome = () =>
  sections()
    .flatMap((el) => [...el.querySelectorAll('.insp-note')])
    .filter((note) => note.textContent === RUN_PROPERTIES_TO_COME).length
const fieldLabels = () => [...shown().querySelectorAll('.k-field__label')].map((el) => el.textContent)

/** The panel as it is displayed: without the sections that do not apply. */
function shown(): HTMLElement {
  const copy = panel().cloneNode(true) as HTMLElement
  for (const off of copy.querySelectorAll('.insp-off')) off.remove()
  return copy
}

/** Every word the displayed panel says: its text, and what its controls are called and described as. */
function words(): string {
  const said = [shown().textContent ?? '']
  for (const el of shown().querySelectorAll('*')) {
    for (const name of ['aria-label', 'title', 'placeholder', 'alt']) {
      const value = el.getAttribute(name)
      if (value) said.push(value)
    }
  }
  return said.join('\n')
}

function register(next: InspectorSections): () => void {
  let undo = () => {}
  act(() => {
    undo = registerInspectorSections(next)
  })
  takeBack.push(undo)
  return () => act(() => undo())
}

/** Sections that say which ids they were given, and keep a record of their lives. */
function recorders() {
  const record = { mounts: 0, unmounts: 0, given: [] as Array<readonly ID[]> }
  function Shape({ nodeIds }: { nodeIds: readonly ID[] }) {
    record.given.push(nodeIds)
    useEffect(() => {
      record.mounts++
      return () => {
        record.unmounts++
      }
    }, [])
    return <output data-testid="shape-run">{nodeIds.join(',')}</output>
  }
  function Connector({ edgeIds }: { edgeIds: readonly ID[] }) {
    return <output data-testid="connector-run">{edgeIds.join(',')}</output>
  }
  return { Shape, Connector, record }
}

const shapeRun = () => panel().querySelector('[data-testid="shape-run"]')?.textContent
const connectorRun = () => panel().querySelector('[data-testid="connector-run"]')?.textContent

/**
 * What AI factory puts before the sections it has in common with Basic, for one kind of thing selected; before
 * them, in both interfaces, the explanation's section.
 */
const FIRST = ['Explanation', 'In a run', 'Look']

/** One of each selection the panel tells apart, with the sections Basic and AI factory have in common. */
const SELECTIONS: Array<{ name: string; selection: Partial<Selection>; common: string[]; kinds: number }> = [
  { name: 'one shape', selection: { nodeIds: ['a'] }, common: ['Diagram inside', 'Position and size', 'Layer'], kinds: 1 },
  { name: 'several shapes', selection: { nodeIds: ['a', 'b'] }, common: ['Position and size', 'Layer'], kinds: 1 },
  { name: 'one connector', selection: { edgeIds: ['ab'] }, common: ['Where it attaches'], kinds: 1 },
  { name: 'several connectors', selection: { edgeIds: ['ab', 'bc'] }, common: ['Where it attaches'], kinds: 1 },
  { name: 'shapes and connectors', selection: { nodeIds: ['a', 'b'], edgeIds: ['ab'] }, common: ['Shapes', 'Connectors'], kinds: 2 },
]

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  takeBack = []
  forgetFolds()
  useDoc.getState().setDocument(sample())
  useUI.setState({
    appMode: 'factory',
    factoryView: 'build',
    selection: { nodeIds: [], edgeIds: [] },
    activeLayerId: useDoc.getState().doc.layers[0].id,
    editing: null,
  })
  stopSync = startStoreSync()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Inspector />))
})

afterEach(() => {
  act(() => {
    for (const undo of takeBack) undo()
  })
  act(() => root.unmount())
  host.remove()
  stopSync()
  vi.restoreAllMocks()
})

describe('the properties panel in the AI factory interface', () => {
  describe('before the Build view has brought its sections', () => {
    it('says so in one quiet line, first in the panel, for shapes and for connectors', () => {
      for (const { name, selection, common, kinds } of SELECTIONS) {
        select(selection)
        if (kinds === 1) {
          expect(titles(), name).toEqual([...FIRST, ...common])
          expect(toCome(), name).toBe(1)
          // The line is all the section holds: no field of any kind.
          expect(section('In a run')?.querySelector('.k-section__body')?.textContent, name).toBe(RUN_PROPERTIES_TO_COME)
          expect(section('In a run')?.querySelectorAll('.k-field, input, button:not(.k-section__toggle)'), name).toHaveLength(0)
        } else {
          // Together they show what is worth changing on many things at once, and a line about what is to come is not.
          expect(titles(), name).toEqual(['Explanation', ...common])
          expect(toCome(), name).toBe(0)
        }
      }
    })

    it('says how the grid looks in one row directly under "Show grid", which is there only while the grid is shown', () => {
      const afterShowGrid = () => fieldLabels()[fieldLabels().indexOf('Show grid') + 1]
      expect(afterShowGrid()).toBe(GRID_STYLE)
      act(() => useDoc.getState().updateSettings({ showGrid: false }))
      expect(afterShowGrid()).toBe('Snap to grid')
      expect(fieldLabels()).not.toContain(GRID_STYLE)
      expect(shown().querySelector(`[aria-label^="${GRID_COLOUR}"]`)).toBeNull()
    })

    it('shows the settings of the diagram without its data flow when nothing is selected', () => {
      // Nothing is said of the factory, not even that something is to come.
      expect(titles()).toEqual(['Look of the diagram', 'Saved views'])
      expect(toCome()).toBe(0)
      expect(fieldLabels()).toEqual(expect.arrayContaining(['Icon set', 'Canvas colour', 'Grid size', 'Labels']))
      expect(fieldLabels()).not.toContain('Speed')
      expect(fieldLabels()).not.toContain('Packet limit')
      expect(fieldLabels()).not.toContain('Show counters')
      expect(shown().querySelector('[aria-label="Data flow speed"]')).toBeNull()
    })
  })

  it('never offers a control of the data flow and never speaks of it, whatever is selected', () => {
    const basicOnly = ['Role', 'Rate', 'Delay', 'Sends to', 'Carries data', 'Speed', 'Weight', 'Packet colour', 'Packet size']
    const check = (name: string) => {
      // "Flow" as a word of its own: a shape may well be called a workflow.
      expect(words(), name).not.toMatch(/data[\s-]?flow|packet|\bflows?\b/i)
      for (const label of basicOnly) expect(fieldLabels(), `${name}: ${label}`).not.toContain(label)
    }
    check('nothing selected')
    for (const { name, selection } of SELECTIONS) {
      select(selection)
      check(name)
    }
    // With the Build view's sections in place as well.
    const { Shape, Connector } = recorders()
    register({ Shape, Connector })
    for (const { name, selection } of SELECTIONS) {
      select(selection)
      check(`${name}, with sections`)
    }
  })

  describe('with the sections of the Build view', () => {
    it('shows them first in the panel, with the ids of what is selected', () => {
      const { Shape, Connector } = recorders()
      register({ Shape, Connector })

      select({ nodeIds: ['a'] })
      expect(titles()).toEqual([...FIRST, 'Diagram inside', 'Position and size', 'Layer'])
      expect(section('In a run')?.querySelector('[data-testid="shape-run"]')?.textContent).toBe('a')
      expect(connectorRun()).toBeUndefined()
      expect(toCome()).toBe(0)

      // In the order they were selected.
      select({ nodeIds: ['c', 'a'] })
      expect(titles()).toEqual([...FIRST, 'Position and size', 'Layer'])
      expect(shapeRun()).toBe('c,a')

      select({ edgeIds: ['ab'] })
      expect(titles()).toEqual([...FIRST, 'Where it attaches'])
      expect(section('In a run')?.querySelector('[data-testid="connector-run"]')?.textContent).toBe('ab')
      expect(shapeRun()).toBeUndefined()

      select({ edgeIds: ['bc', 'ab'] })
      expect(connectorRun()).toBe('bc,ab')

      select({})
      expect(titles()).toEqual(['Look of the diagram', 'Saved views'])
      expect(shapeRun()).toBeUndefined()
      expect(connectorRun()).toBeUndefined()
    })

    it('shows both first, each under its own name, when shapes and connectors are selected together', () => {
      const { Shape, Connector } = recorders()
      register({ Shape, Connector })
      select({ nodeIds: ['a', 'b'], edgeIds: ['ab'] })
      expect(titles()).toEqual(['Explanation', 'Shapes in a run', 'Connectors in a run', 'Shapes', 'Connectors'])
      expect(section('Shapes in a run')?.querySelector('[data-testid="shape-run"]')?.textContent).toBe('a,b')
      expect(section('Connectors in a run')?.querySelector('[data-testid="connector-run"]')?.textContent).toBe('ab')
    })

    it('shows them in every view of the interface', () => {
      const { Shape } = recorders()
      register({ Shape })
      select({ nodeIds: ['b'] })
      for (const view of FACTORY_VIEWS) {
        act(() => useUI.getState().setFactoryView(view))
        expect(titles(), view).toEqual([...FIRST, 'Diagram inside', 'Position and size', 'Layer'])
        expect(shapeRun(), view).toBe('b')
      }
    })

    it('mounts them afresh for another selection, and hands them one list of ids for as long as it lasts', () => {
      const { Shape, record } = recorders()
      register({ Shape })
      select({ nodeIds: ['a', 'b'] })
      expect(record.mounts).toBe(1)
      const first = record.given[0]
      expect(first).toEqual(['a', 'b'])

      // Edits of the selected shapes and of others draw the panel again: the section stays, with the same list.
      act(() => useDoc.getState().updateNodes(['a'], { label: 'Renamed' }))
      act(() => useDoc.getState().updateNodes(['c'], { position: { x: 640, z: 40 } }))
      expect(record.given.length).toBeGreaterThan(1)
      expect(record.given.every((ids) => ids === first)).toBe(true)
      expect(record.mounts).toBe(1)
      expect(record.unmounts).toBe(0)

      // Another selection is another section: nothing kept for the first is handed to the second.
      select({ nodeIds: ['b'] })
      expect(record.unmounts).toBe(1)
      expect(record.mounts).toBe(2)
      expect(record.given[record.given.length - 1]).toEqual(['b'])
      expect(shapeRun()).toBe('b')
    })

    it('leaves out a shape that is gone', () => {
      const { Shape } = recorders()
      register({ Shape })
      // Before the stores have caught up with each other, the selection can still name a shape that was deleted.
      act(() => useUI.setState({ selection: { nodeIds: ['a', 'gone'], edgeIds: [] } }))
      expect(shapeRun()).toBe('a')
    })

    it('takes them when they are registered late, and says they are to come once they are taken away', () => {
      const { Shape, Connector } = recorders()
      select({ nodeIds: ['a'] })
      expect(toCome()).toBe(1)

      const removeShape = register({ Shape })
      expect(toCome()).toBe(0)
      expect(shapeRun()).toBe('a')

      // Sections for shapes alone: connectors still have theirs to come…
      select({ edgeIds: ['ab'] })
      expect(titles()).toEqual([...FIRST, 'Where it attaches'])
      expect(toCome()).toBe(1)
      // …which a selection of both kinds does not dwell on.
      select({ nodeIds: ['a'], edgeIds: ['ab'] })
      expect(titles()).toEqual(['Explanation', 'Shapes in a run', 'Shapes', 'Connectors'])
      expect(toCome()).toBe(0)

      select({ nodeIds: ['a'] })
      removeShape()
      expect(shapeRun()).toBeUndefined()
      expect(toCome()).toBe(1)

      register({ Connector })
      select({ edgeIds: ['ab'] })
      expect(connectorRun()).toBe('ab')
      expect(toCome()).toBe(0)
    })

    it('keeps the rest of the panel when a section fails, and tries it again with the next selection', () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      function Shape({ nodeIds }: { nodeIds: readonly ID[] }) {
        if (nodeIds.includes('a')) throw new Error('No run properties for Alpha')
        return <output data-testid="shape-run">{nodeIds.join(',')}</output>
      }
      register({ Shape })

      select({ nodeIds: ['a'] })
      expect(titles()).toEqual([...FIRST, 'Diagram inside', 'Position and size', 'Layer'])
      const failed = section('In a run')?.querySelector('[role="alert"]')
      expect(failed?.textContent).toContain('Run properties stopped working')
      expect(failed?.textContent).toContain('No run properties for Alpha')
      // The shape can still be given its text, its colours and its place.
      expect(panel().querySelector('textarea')?.value).toBe('Alpha')
      expect(panel().querySelector('input[aria-label="Width"]')).not.toBeNull()

      select({ nodeIds: ['b'] })
      expect(section('In a run')?.querySelector('[role="alert"]')).toBeNull()
      expect(shapeRun()).toBe('b')
    })
  })

  describe('how things look, after what they do in a run', () => {
    const toggle = (title: string) => section(title)!.querySelector<HTMLButtonElement>('.k-section__toggle')!
    const open = (title: string) => toggle(title).getAttribute('aria-expanded') === 'true'
    const lookLabels = () => [...section('Look')!.querySelectorAll('.k-field__label')].map((el) => el.textContent)

    it('has a title of its own and is open for as long as the Build view has brought nothing to stand above it', () => {
      select({ nodeIds: ['a'] })
      expect(open('Look')).toBe(true)
      expect(lookLabels()).toEqual(expect.arrayContaining(['Kind', 'Name', 'Fill', 'Border', 'Text colour', 'Text size', 'Opacity']))
      select({ edgeIds: ['ab'] })
      expect(open('Look')).toBe(true)
      expect(lookLabels()).toEqual(expect.arrayContaining(['Text', PATH, 'Line', DASHES, 'Start head', 'End head', 'Opacity']))
      select({})
      expect(open('Look of the diagram')).toBe(true)
      expect([...section('Look of the diagram')!.querySelectorAll('.k-field__label')].map((el) => el.textContent)).toEqual(
        expect.arrayContaining(['Icon set', 'Canvas colour', 'Grid size', 'Show grid', 'Labels']),
      )
    })

    it('is folded to begin with once the Build view has brought its part, each kind by its own part', () => {
      const { Shape } = recorders()
      register({ Shape })
      select({ nodeIds: ['a'] })
      expect(open('Look')).toBe(false)
      // The fields are there, folded away with the section: the shape can still be found by its text.
      expect(lookLabels()).toContain('Fill')
      // Connectors and the diagram have nothing above their look yet.
      select({ edgeIds: ['ab'] })
      expect(open('Look')).toBe(true)
      select({})
      expect(open('Look of the diagram')).toBe(true)

      register({ Shape, Connector: recorders().Connector, Diagram: () => <output data-testid="factory-run">hours</output> })
      expect(open('Look of the diagram')).toBe(false)
      select({ edgeIds: ['ab'] })
      expect(open('Look')).toBe(false)
    })

    it('stays as the person left it while the selection changes', () => {
      const { Shape } = recorders()
      register({ Shape })
      select({ nodeIds: ['a'] })
      act(() => toggle('Look').click())
      expect(open('Look')).toBe(true)
      select({ nodeIds: ['b', 'c'] })
      select({})
      select({ nodeIds: ['c'] })
      expect(open('Look')).toBe(true)
    })

    it('keeps its place and its name in Basic: under the header and the explanation, with no title', () => {
      act(() => useUI.getState().setAppMode('basic'))
      select({ nodeIds: ['a'] })
      expect(titles()).toEqual(['Explanation', 'Diagram inside', 'Position and size', 'Layer', 'Data flow'])
      const displayed = [...panel().querySelector('.insp__body')!.children].filter((el) => !el.classList.contains('insp-off'))
      // The explanation's section stands first in both interfaces: how the shape looks follows it.
      expect(displayed[1].className).toBe('insp-lead')
      expect(displayed[1].querySelector('.k-section__title')).toBeNull()
    })
  })

  describe('what the Build view says of the factory, while nothing is selected', () => {
    const factoryRun = () => panel().querySelector('[data-testid="factory-run"]')

    it('comes first in the panel, and goes when something is selected', () => {
      let mounted = 0
      function Diagram() {
        useEffect(() => {
          mounted++
          return () => {
            mounted--
          }
        }, [])
        return <output data-testid="factory-run">Office hours</output>
      }
      register({ Diagram })
      expect(titles()).toEqual(['Factory', 'Look of the diagram', 'Saved views'])
      expect(section('Factory')?.querySelector('[data-testid="factory-run"]')?.textContent).toBe('Office hours')
      expect(section('Factory')?.querySelector('.k-section__toggle')?.getAttribute('aria-expanded')).toBe('true')
      expect(mounted).toBe(1)

      select({ nodeIds: ['a'] })
      expect(titles()).toEqual([...FIRST, 'Diagram inside', 'Position and size', 'Layer'])
      expect(factoryRun()).toBeNull()
      expect(mounted).toBe(0)

      select({})
      expect(mounted).toBe(1)
    })

    it('leaves nothing in that place until it is brought, and once it is taken back', () => {
      const everyTitle = () => [...panel().querySelectorAll('.k-section__title')].map((el) => el.textContent)
      expect(everyTitle()).not.toContain('Factory')
      const remove = register({ Diagram: () => <output data-testid="factory-run">Office hours</output> })
      expect(everyTitle()[0]).toBe('Factory')
      remove()
      expect(everyTitle()).not.toContain('Factory')
      expect(titles()).toEqual(['Look of the diagram', 'Saved views'])
      expect(toCome()).toBe(0)
    })

    it('is not in Basic', () => {
      register({ Diagram: () => <output data-testid="factory-run">Office hours</output> })
      act(() => useUI.getState().setAppMode('basic'))
      expect(titles()).toEqual(['Data flow', 'Saved views'])
      expect(factoryRun()).toBeNull()
    })

    it('keeps the rest of the panel when it fails', () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      register({
        Diagram: () => {
          throw new Error('No office hours')
        },
      })
      expect(titles()).toEqual(['Factory', 'Look of the diagram', 'Saved views'])
      expect(section('Factory')?.querySelector('[role="alert"]')?.textContent).toContain('Factory settings stopped working')
      expect(fieldLabels()).toEqual(expect.arrayContaining(['Icon set', 'Canvas colour']))
    })
  })

  describe('beside the Basic interface', () => {
    const basic = () => act(() => useUI.getState().setAppMode('basic'))
    const factory = () => act(() => useUI.getState().setAppMode('factory'))

    it('gives way to "Data flow" in Basic, sections of the Build view or not', () => {
      const { Shape, Connector } = recorders()
      register({ Shape, Connector })
      basic()
      expect(titles()).toEqual(['Data flow', 'Saved views'])
      for (const { name, selection, common, kinds } of SELECTIONS) {
        select(selection)
        expect(titles(), name).toEqual(['Explanation', ...(kinds === 1 ? [...common, 'Data flow'] : common)])
        expect(shapeRun(), name).toBeUndefined()
        expect(connectorRun(), name).toBeUndefined()
        expect(toCome(), name).toBe(0)
      }
      select({ nodeIds: ['a'] })
      expect(fieldLabels()).toEqual(expect.arrayContaining(['Role', 'Rate', 'Delay', 'Sends to']))
      select({ edgeIds: ['ab'] })
      expect(fieldLabels()).toEqual(expect.arrayContaining(['Carries data', 'Speed', 'Weight', 'Packet colour', 'Packet size']))

      // And back, with the selection kept.
      factory()
      expect(titles()).toEqual([...FIRST, 'Where it attaches'])
      expect(connectorRun()).toBe('ab')
    })

    it('keeps its fold while the selection changes, and a fold of one says nothing about the other', () => {
      const toggle = (title: string) => section(title)!.querySelector<HTMLButtonElement>('.k-section__toggle')!
      select({ nodeIds: ['a'] })
      act(() => toggle('In a run').click())
      expect(toggle('In a run').getAttribute('aria-expanded')).toBe('false')
      // Folded for one shape, folded for the next ones.
      select({ edgeIds: ['ab'] })
      select({ nodeIds: ['b', 'c'] })
      expect(toggle('In a run').getAttribute('aria-expanded')).toBe('false')
      // Folding the run properties away says nothing about the data flow.
      basic()
      expect(toggle('Data flow').getAttribute('aria-expanded')).toBe('true')
    })

    it('keeps a fold through a visit to the other interface, each section its own', () => {
      const toggle = (title: string) => section(title)!.querySelector<HTMLButtonElement>('.k-section__toggle')!
      const open = (title: string) => toggle(title).getAttribute('aria-expanded') === 'true'
      select({ nodeIds: ['a'] })
      act(() => toggle('In a run').click())
      act(() => toggle('Layer').click())
      act(() => toggle('Look').click())

      // Basic has "Data flow" there, which nobody folded; "Layer" is the same section in both.
      basic()
      expect(open('Data flow')).toBe(true)
      expect(open('Layer')).toBe(false)
      act(() => toggle('Data flow').click())

      factory()
      expect(open('In a run')).toBe(false)
      expect(open('Look')).toBe(false)
      expect(open('Layer')).toBe(false)

      basic()
      expect(open('Data flow')).toBe(false)
      // The connectors' "Data flow" is another section, and was never folded.
      select({ edgeIds: ['ab'] })
      expect(open('Data flow')).toBe(true)
      // Unfolded again, it comes back unfolded.
      select({ nodeIds: ['a'] })
      act(() => toggle('Data flow').click())
      factory()
      basic()
      expect(open('Data flow')).toBe(true)
    })

    it('leaves no trace of the other interface in the panel, displayed or not', () => {
      const { Shape, Connector } = recorders()
      register({ Shape, Connector })
      const everyTitle = () => [...panel().querySelectorAll('.k-section__title')].map((el) => el.textContent)
      for (const { name, selection } of [{ name: 'nothing', selection: {} }, ...SELECTIONS]) {
        select(selection)
        // AI factory: not a word of the data flow, in sections that are displayed or in those that are not.
        expect(panel().innerHTML, name).not.toMatch(/data[\s-]?flow|packet/i)
        expect(everyTitle().filter((title) => /in a run$/i.test(title ?? '')), name).toHaveLength(2)
      }
      basic()
      for (const { name, selection } of [{ name: 'nothing', selection: {} }, ...SELECTIONS]) {
        select(selection)
        // Basic: the sections it always had, and no others. (The explanation's section is in both interfaces,
        // while something is selected: it is no trace of the other one.)
        expect(panel().innerHTML, name).not.toMatch(/in a run|run properties/i)
        expect(everyTitle().filter((title) => title !== 'Explanation'), name).toEqual([
          'Data flow',
          'Saved views',
          'Shapes',
          'Diagram inside',
          'Position and size',
          'Layer',
          'Data flow',
          'Connectors',
          'Where it attaches',
          'Data flow',
        ])
      }
    })
  })
})
