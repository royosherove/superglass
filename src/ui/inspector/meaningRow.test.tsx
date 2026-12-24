// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { LINE_MEANINGS } from '../../model/lineMeaning'
import { withSankey } from '../../model/sankey'
import { budget, sankeyRecord } from '../../model/testing/sankeys'
import type { ArchDocument, EdgeItem, ID, LinkRole } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { click, key, mount, prepare, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { Inspector } from '../Inspector'
import { ShapeOptionsDialog } from '../shapeOptions/ShapeOptionsDialog'
import { forgetShapeOptions, openShapeOptions } from '../shapeOptions/store'
import { ConnectorPartBody } from './ConnectorPartBody'
import { CONNECTOR_PART } from './connectorParts'
import { forgetFolds } from './folds'
import { meaningLabel, meaningSentence, NOTHING_TRAVELS } from './meaningWords'
import { DASHES } from './options'

/*
 * The row of a connector's look that says what the connector means of its two shapes: where it stands, what its
 * switch reads and lays, and what its hint says, in the right bar, in the dialog of a connector's options and
 * as the one mount of the part draws it, on the real stores.
 */

const WORD = LINE_MEANINGS[0]
const LABEL = 'Trusts'
const READS = 'Its start trusts its end.'
const BOTH = `${READS} ${NOTHING_TRAVELS}`

const SAIL = 'pier-ferry'
const LOAD = 'ferry-crane'
const ROUND = 'ferry-ferry'
const ADRIFT = 'crane-sunk'
const BAND = 'e-Salary-Budget'

/** Three shapes of a harbour, two connectors between them, one from a shape to itself and one whose end names a shape that is gone. */
function harbour(): ArchDocument {
  const made = createDocument('Harbour')
  const layerId = made.layers[0].id
  for (const [at, id] of ['pier', 'ferry', 'crane'].entries()) made.nodes[id] = createNode({ id, layerId, kind: 'box', x: at * 400, z: 0, label: id })
  for (const id of [SAIL, LOAD, ROUND, ADRIFT]) {
    const [source, target] = id.split('-')
    made.edges[id] = createEdge({ id, source, target })
  }
  return made
}

/** A Sankey of the model's tests with one plain connector between two shapes beside it. */
function ledger(): ArchDocument {
  const made = withSankey(budget(), { ...sankeyRecord(), unit: '$' })
  const layerId = made.layers[0].id
  for (const [at, id] of ['pier', 'ferry'].entries()) made.nodes[id] = createNode({ id, layerId, kind: 'box', x: at * 400, z: 900, label: id })
  made.edges[SAIL] = createEdge({ id: SAIL, source: 'pier', target: 'ferry' })
  return made
}

const line = (id: ID): EdgeItem => useDoc.getState().doc.edges[id]
const said = (...ids: ID[]) => ids.map((id) => line(id).means)
const change = (id: ID, recipe: (edge: EdgeItem) => void): void => act(() => useDoc.getState().apply((draft) => recipe(draft.edges[id]), { history: false }))
const say = (...ids: ID[]): void => ids.forEach((id) => change(id, (edge) => void (edge.means = WORD)))
const select = (selection: { nodeIds?: ID[]; edgeIds?: ID[] }): void => act(() => useUI.getState().select({ nodeIds: [], edgeIds: [], ...selection }))
const basic = (): void => act(() => useUI.setState({ appMode: 'basic' }))

const rows = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.k-field')].filter((field) => field.querySelector('.k-field__label')?.textContent === LABEL)
const toggle = (root: ParentNode): HTMLInputElement => rows(root)[0].querySelector<HTMLInputElement>('input[role="switch"]')!
const hint = (root: ParentNode): string | null => rows(root)[0].querySelector('.k-field__hint')?.textContent ?? null
/** What the row reads: on or off, and its hint. */
const reads = (root: ParentNode) => [toggle(root).checked, hint(root)]
/** The words another element of the page gives the switch: `aria-labelledby` names it, `aria-describedby` says more of it. */
const given = (root: ParentNode, by: 'aria-labelledby' | 'aria-describedby') => document.getElementById(toggle(root).getAttribute(by) ?? '')?.textContent ?? null

/** The line of these connectors as the one mount of the part draws it, drawn anew whenever the drawing changes. */
function Line({ ids, factory }: { ids: ID[]; factory: boolean }) {
  const edges = useDoc((s) => s.doc.edges)
  return <ConnectorPartBody part={CONNECTOR_PART.line} selection={{ edges: ids.map((id) => edges[id]), ids, factory, together: false }} />
}
const part = (ids: ID[], factory = false): HTMLElement => mount(<Line ids={ids} factory={factory} />)

const VIEWS = [
  {
    name: 'the right bar',
    open: (id: ID): HTMLElement => {
      const bar = mount(<Inspector />)
      select({ edgeIds: [id] })
      return bar.querySelector<HTMLElement>(`[data-part~="${CONNECTOR_PART.line}"]`)!
    },
  },
  {
    name: 'the options of a connector',
    open: (id: ID): HTMLElement => {
      mount(<ShapeOptionsDialog />)
      select({ edgeIds: [id] })
      act(() => openShapeOptions())
      const dialog = document.querySelector<HTMLElement>('[data-testid="shape-options"]')!
      click([...dialog.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === 'Look')!)
      return dialog.querySelector<HTMLElement>(`[data-part~="${CONNECTOR_PART.line}"]`)!
    },
  },
]

let stopSync: () => void

beforeEach(() => {
  prepare()
  forgetFolds()
  forgetShapeOptions()
  useDoc.getState().setDocument(harbour())
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, editing: null, dialog: null })
  stopSync = startStoreSync()
})
afterEach(() => {
  unmountAll()
  stopSync()
})

describe.each(VIEWS)('the row of what a connector means, in $name', ({ open }) => {
  it.each([
    ['a connector between two shapes', SAIL],
    ['a connector from a shape to itself', ROUND],
  ])('stands once, straight under the dashes of the line and above its heads: %s', (_told, id) => {
    const look = open(id)
    const fields = [...look.querySelectorAll('.k-field__label')].map((label) => label.textContent)
    expect(rows(document).length).toBe(1)
    expect(fields.slice(fields.indexOf(DASHES), fields.indexOf(DASHES) + 3)).toEqual([DASHES, LABEL, 'Start head'])
  })

  it('a press lays the word and the hint says which way it reads; a second press takes the key off; one step of Undo each', () => {
    const look = open(SAIL)
    expect(reads(look)).toEqual([false, null])
    click(toggle(look))
    expect([said(SAIL), reads(look), undoSteps()]).toEqual([[WORD], [true, BOTH], 1])
    click(toggle(look))
    expect([Object.hasOwn(line(SAIL), 'means'), reads(look), undoSteps()]).toEqual([false, [false, null], 2])
  })
})

describe('the row of what a connector means', () => {
  it('says its label and its sentence from the table of the words', () => {
    expect([meaningLabel(WORD), meaningSentence(WORD), LABEL.toLowerCase()]).toEqual([LABEL, READS, WORD])
  })

  it('is not there while a shape is selected too, nor on bands of a Sankey alone', () => {
    const bar = mount(<Inspector />)
    select({ nodeIds: ['pier'], edgeIds: [SAIL] })
    expect(rows(bar)).toEqual([])
    select({ edgeIds: [SAIL] })
    expect(rows(bar).length).toBe(1)
    act(() => useDoc.getState().setDocument(ledger()))
    select({ edgeIds: [BAND] })
    expect([bar.querySelector(`[data-part~="${CONNECTOR_PART.line}"]`) !== null, rows(bar)]).toEqual([true, []])
  })

  it('reads off, Mixed and on; a press on Mixed lays the word on all in one step of Undo, and the sentence stands only while all say it', () => {
    basic()
    const look = part([SAIL, LOAD])
    expect(reads(look)).toEqual([false, null])
    say(SAIL)
    expect(reads(look)).toEqual([false, 'Mixed'])
    click(toggle(look))
    expect([said(SAIL, LOAD), reads(look), undoSteps()]).toEqual([[WORD, WORD], [true, READS], 1])
    act(() => useDoc.getState().undo())
    expect([said(SAIL, LOAD), reads(look)]).toEqual([[WORD, undefined], [false, 'Mixed']])
  })

  it('over a mixed selection the switch is still named by the row, and Mixed is said of it as the hint of the row', () => {
    say(SAIL)
    const look = part([SAIL, LOAD])
    expect([toggle(look).getAttribute('role'), given(look, 'aria-labelledby'), given(look, 'aria-describedby'), toggle(look).getAttribute('aria-label')]).toEqual(['switch', LABEL, 'Mixed', null])
    expect(rows(look)[0].querySelector('.k-switch__label')).toBeNull()
  })

  it('names its switch by the row and tells which way it reads before the press: no name of its own, the sentence as its title', () => {
    const look = part([SAIL])
    expect([given(look, 'aria-labelledby'), toggle(look).getAttribute('aria-label'), toggle(look).title]).toEqual([LABEL, null, READS])
    expect(look.querySelectorAll('[aria-label]').length).toBe(part([LOAD]).querySelectorAll('[aria-label]').length)
  })

  it('Enter on the switch does what a press does', () => {
    const look = part([SAIL])
    key(toggle(look), 'Enter')
    expect([said(SAIL), undoSteps()]).toEqual([[WORD], 1])
    key(toggle(look), 'Enter')
    expect([Object.hasOwn(line(SAIL), 'means'), undoSteps()]).toEqual([false, 2])
  })

  const STORED: Array<[string, ID, LinkRole | undefined, string]> = [
    ['a connector that stores no role', SAIL, undefined, BOTH],
    ['a connector from a shape to itself', ROUND, undefined, BOTH],
    ['the stored role of a relation', SAIL, 'link', BOTH],
    ['the stored role of a hand-off', SAIL, 'flow', READS],
    ['the stored role of a call', SAIL, 'call', READS],
  ]
  it.each(STORED)('in AI factory, on %s, the hint says that nothing travels in a run only where the connector is a relation there; never in Basic', (_told, id, role, hinted) => {
    say(id)
    if (role) change(id, (edge) => void (edge.factory = { role }))
    expect(reads(part([id], true))).toEqual([true, hinted])
    expect(reads(part([id], false))).toEqual([true, READS])
  })

  it('says the second sentence of several connectors only while every one is a relation in a run', () => {
    say(SAIL, LOAD)
    const look = part([SAIL, LOAD], true)
    expect(hint(look)).toBe(BOTH)
    change(LOAD, (edge) => void (edge.factory = { role: 'flow' }))
    expect(hint(look)).toBe(READS)
  })

  it('draws on a dotted connector, on one whose end names a shape that is gone and on a band selected beside a plain line', () => {
    change(SAIL, (edge) => void (edge.style.dash = 'dotted'))
    say(SAIL, ADRIFT)
    const bar = mount(<Inspector />)
    for (const id of [SAIL, ADRIFT]) {
      select({ edgeIds: [id] })
      expect(reads(bar), id).toEqual([true, BOTH])
    }
    act(() => useDoc.getState().setDocument(ledger()))
    say(BAND)
    select({ edgeIds: [BAND, SAIL] })
    expect(reads(bar)).toEqual([false, 'Mixed'])
    click(toggle(bar))
    expect(said(BAND, SAIL)).toEqual([WORD, WORD])
  })

  it('reads off where a connector holds a word that the table does not know, and a press lays the word of the table', () => {
    change(SAIL, (edge) => void (edge.means = 'owes' as never))
    const look = part([SAIL])
    expect(reads(look)).toEqual([false, null])
    click(toggle(look))
    expect([said(SAIL), reads(look)[0]]).toEqual([[WORD], true])
  })
})
