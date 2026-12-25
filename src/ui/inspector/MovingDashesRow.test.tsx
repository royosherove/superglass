// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../../api/ops'
import { registerAllCommands } from '../../commands/defs'
import { hasDashes, standsByDrawing } from '../../look/dashesTravel'
import type { StandsByDrawing } from '../../look/dashesTravel'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { withSankey } from '../../model/sankey'
import { budget, sankeyRecord } from '../../model/testing/sankeys'
import type { ArchDocument, DashStyle, EdgeItem, ID } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { asWhereNoFolderCame, folderHasCome } from '../chrome/leanStands'
import { click, key, mount, prepare, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { Inspector } from '../Inspector'
import { ToolLine } from '../lean/ToolLine'
import { SelectionToolbar } from '../SelectionToolbar'
import { ShapeOptionsDialog } from '../shapeOptions/ShapeOptionsDialog'
import { forgetShapeOptions, openShapeOptions } from '../shapeOptions/store'
import { ConnectorPartBody } from './ConnectorPartBody'
import { CONNECTOR_PART } from './connectorParts'
import { forgetFolds } from './folds'
import { standingSentence } from './MovingDashesRow'
import { DASHES_MOVE, DASHES_STAND, MOVEMENT_NOT_DRAWN, MOVING_DASHES, NO_DASHES_TO_MOVE } from './movingDashesWords'
import WORDS_SOURCE from './movingDashesWords.ts?raw'
import { DASHES } from './options'
import { PART_TITLE } from './partNames'
import { PULSING_GLOW } from './pulsingGlowWords'

/*
 * The row of a connector's look that makes its dashes move or stand: where it stands, which choice it lights,
 * what a press lays, that showing it writes nothing, and the sentence under it, in the right bar, in the dialog
 * of a connector's options, as the one mount of the part draws it and in the simple interface, on the real stores.
 */

const ON = 'march'
const SHOUTED = 'MARCH'
const LATER = 'drift'
const BREATH = 'pulse'
/** What a connector may say of its movement: nothing, the word of the row, two that no row lays, and the word of the row of the glow. */
const WORDS: Array<string | undefined> = [undefined, ON, SHOUTED, LATER, BREATH]
const DASHINGS: DashStyle[] = ['solid', 'dashed', 'dotted']
interface Pair {
  dash: DashStyle
  word: string | undefined
}
const PAIRS: Pair[] = DASHINGS.flatMap((dash) => WORDS.map((word) => ({ dash, word })))
const told = ({ dash, word }: Pair): string => `${dash}, ${word ?? 'no word'}`
const TOLD: Array<[string, Pair]> = PAIRS.map((pair) => [told(pair), pair])
/** Where the row is due: asked of the module that the row asks. A word of the glow alone does not call it. */
const due = ({ dash, word }: Pair): boolean => hasDashes(dash) || (word !== undefined && word !== BREATH)
/** The row of the glow stands straight behind this one, or in its place, for a line that is set to pulse. */
const rowAfter = ({ word }: Pair): string => (word === BREATH ? PULSING_GLOW : FIRST_ROW_AFTER)

const BELT = 'kiln-shelf'
const CHUTE = 'shelf-crate'
const HOIST = 'crate-cart'
const RAMP = 'kiln-cart'
const ALL = [BELT, CHUTE, HOIST, RAMP]
const FIRST_ROW_AFTER = 'Trusts'

/** Four shapes of a pottery and four connectors between them, each solid and saying no word. */
function pottery(): ArchDocument {
  const made = createDocument('Pottery')
  const layerId = made.layers[0].id
  for (const [at, id] of ['kiln', 'shelf', 'crate', 'cart'].entries()) made.nodes[id] = createNode({ id, layerId, kind: 'box', x: at * 400, z: 0, label: id })
  for (const id of ALL) {
    const [source, target] = id.split('-')
    made.edges[id] = createEdge({ id, source, target })
  }
  return made
}

const line = (id: ID): EdgeItem => useDoc.getState().doc.edges[id]
const words = (...ids: ID[]) => ids.map((id) => line(id).style.animate)
const bytes = (): string => serializeDocument(useDoc.getState().doc)
const change = (id: ID, recipe: (edge: EdgeItem) => void): void => act(() => useDoc.getState().apply((draft) => recipe(draft.edges[id]), { history: false }))
/** Lays a pair on a connector as a file would hold it: no key where no word is said. */
function lay(id: ID, { dash, word }: Pair): void {
  change(id, (edge) => {
    edge.style.dash = dash
    if (word === undefined) delete edge.style.animate
    else edge.style.animate = word
  })
}
const select = (selection: { nodeIds?: ID[]; edgeIds?: ID[] }): void => act(() => useUI.getState().select({ nodeIds: [], edgeIds: [], ...selection }))

const rows = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.k-field')].filter((field) => field.querySelector('.k-field__label')?.textContent === MOVING_DASHES)
const group = (root: ParentNode): HTMLElement => rows(root)[0].querySelector<HTMLElement>('[role="radiogroup"]')!
const choice = (root: ParentNode, name: string): HTMLElement => [...group(root).querySelectorAll<HTMLElement>('[role="radio"]')].find((each) => each.textContent === name)!
const lit = (root: ParentNode): string | null => group(root).querySelector('[role="radio"][aria-checked="true"]')?.textContent ?? null
const hint = (root: ParentNode): string | null => rows(root)[0].querySelector('.k-field__hint')?.textContent ?? null
/** What the row reads: the lit choice, or none, and its hint. */
const reads = (root: ParentNode) => [lit(root), hint(root)]
const labels = (root: ParentNode) => [...root.querySelectorAll('.k-field__label')].map((label) => label.textContent)
/** The names of the rows from Dashes on, as many as asked. */
const fromDashes = (root: ParentNode, count: number) => labels(root).slice(labels(root).indexOf(DASHES), labels(root).indexOf(DASHES) + count)

/** The line of these connectors as the one mount of the part draws it, drawn anew whenever the drawing changes. */
function Line({ ids }: { ids: ID[] }) {
  const edges = useDoc((s) => s.doc.edges)
  return <ConnectorPartBody part={CONNECTOR_PART.line} selection={{ edges: ids.map((id) => edges[id]), ids, factory: false, together: false }} />
}
const part = (...ids: ID[]): HTMLElement => mount(<Line ids={ids} />)

function inTheBar(...ids: ID[]): HTMLElement {
  const bar = mount(<Inspector />)
  select({ edgeIds: ids })
  return bar.querySelector<HTMLElement>(`[data-part~="${CONNECTOR_PART.line}"]`)!
}
function inTheOptions(...ids: ID[]): HTMLElement {
  mount(<ShapeOptionsDialog />)
  select({ edgeIds: ids })
  act(() => openShapeOptions())
  const dialog = document.querySelector<HTMLElement>('[data-testid="shape-options"]')!
  click([...dialog.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === 'Look')!)
  return dialog.querySelector<HTMLElement>(`[data-part~="${CONNECTOR_PART.line}"]`)!
}
const VIEWS = [
  { name: 'the right bar', open: inTheBar },
  { name: 'the options of a connector', open: inTheOptions },
  { name: 'the one mount of the part', open: part },
]

let stopSync: () => void

beforeEach(() => {
  prepare()
  forgetFolds()
  forgetShapeOptions()
  useDoc.getState().setDocument(pottery())
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, editing: null, dialog: null })
  stopSync = startStoreSync()
})
afterEach(() => {
  unmountAll()
  stopSync()
})

describe.each(VIEWS)('where the row of moving dashes stands, in $name', ({ open }) => {
  it.each(TOLD)('once, straight under the dashes, where the line has dashes or dots or says a word that is not of the glow, and not otherwise: %s', (_told, pair) => {
    lay(BELT, pair)
    const look = open(BELT)
    expect(rows(document).length).toBe(due(pair) ? 1 : 0)
    expect(fromDashes(look, 3)).toEqual(due(pair) ? [DASHES, MOVING_DASHES, rowAfter(pair)] : [DASHES, rowAfter(pair), pair.word === BREATH ? FIRST_ROW_AFTER : 'Start head'])
  })
})

describe('where the row of moving dashes stands', () => {
  it.each([VIEWS[0], VIEWS[2]])('once for several connectors of which one is dashed, straight under the dashes: $name', ({ open }) => {
    lay(CHUTE, { dash: 'dashed', word: undefined })
    const look = open(BELT, CHUTE, HOIST)
    expect([rows(document).length, fromDashes(look, 3)]).toEqual([1, [DASHES, MOVING_DASHES, FIRST_ROW_AFTER]])
  })

  it('in thirteen of the fifteen pairs: all but the solid lines that say no word or the word of the glow', () => {
    expect([PAIRS.length, PAIRS.filter(due).length, PAIRS.filter((pair) => !due(pair)).map(told)]).toEqual([15, 13, ['solid, no word', `solid, ${BREATH}`]])
  })

  it('not while a shape is selected too, and not for a band of a Sankey that keeps the word', () => {
    lay(BELT, { dash: 'dashed', word: ON })
    const bar = mount(<Inspector />)
    select({ nodeIds: ['kiln'], edgeIds: [BELT] })
    expect(rows(bar)).toEqual([])
    select({ edgeIds: [BELT] })
    expect(rows(bar).length).toBe(1)
    const flows = withSankey(budget(), { ...sankeyRecord(), unit: 'kg' })
    const band = Object.keys(flows.edges)[0]
    act(() => useDoc.getState().setDocument(flows))
    lay(band, { dash: 'dashed', word: ON })
    select({ edgeIds: [band] })
    expect([bar.querySelector(`[data-part~="${CONNECTOR_PART.line}"]`) !== null, rows(bar)]).toEqual([true, []])
  })
})

/** The sentence that is due under a pair: asked of the module that the row asks, for a line that says a word. */
function sentenceDue({ dash, word }: Pair): string | null {
  const reason = word === undefined ? null : standsByDrawing({ dash, animate: word })
  return (reason && standingSentence(reason)) ?? null
}

describe('what the row of moving dashes reads', () => {
  it.each(TOLD.filter(([, pair]) => due(pair)))('On only for its own word to the letter, Off for no word and for the word of the glow, else no choice; the sentence only where a set line stands as it is drawn: %s', (_told, pair) => {
    lay(BELT, pair)
    const look = part(BELT)
    expect(reads(look)).toEqual([pair.word === undefined || pair.word === BREATH ? DASHES_STAND : pair.word === ON ? DASHES_MOVE : null, sentenceDue(pair)])
  })

  it('says its two sentences in exactly the pairs of their reasons, and none where the dashes travel or no word is set', () => {
    const saying = (sentence: string) => PAIRS.filter((pair) => sentenceDue(pair) === sentence).map(told)
    expect(saying(NO_DASHES_TO_MOVE)).toEqual([`solid, ${ON}`])
    expect(saying(MOVEMENT_NOT_DRAWN)).toEqual(PAIRS.filter(({ word }) => word !== undefined && standsByDrawing({ dash: 'dashed', animate: word }) === 'word not drawn').map(told))
    // A line that says pulse and has no glow stands for a reason of the glow: this row of the dashes has no sentence for it.
    const quiet = PAIRS.filter((pair) => sentenceDue(pair) === null && pair.word !== undefined).map((pair) => standsByDrawing({ dash: pair.dash, animate: pair.word }))
    expect(quiet.every((reason) => reason === null || reason === 'no glow')).toBe(true)
  })

  it.each<[string, Pair[], Array<string | null>]>([
    ['one moves and one says nothing', [{ dash: 'dashed', word: ON }, { dash: 'dashed', word: undefined }], [null, 'Mixed']],
    ['two words that differ by their capitals', [{ dash: 'dotted', word: ON }, { dash: 'dashed', word: SHOUTED }], [null, 'Mixed']],
    ['a solid line that moves beside a word of a later copy and a line that says nothing', [{ dash: 'solid', word: ON }, { dash: 'dashed', word: LATER }, { dash: 'solid', word: undefined }], [null, 'Mixed']],
    ['every one the same word of a later copy', [{ dash: 'dashed', word: LATER }, { dash: 'dotted', word: LATER }], [null, MOVEMENT_NOT_DRAWN]],
    ['every one moves and one of them is solid', [{ dash: 'dashed', word: ON }, { dash: 'solid', word: ON }], [DASHES_MOVE, NO_DASHES_TO_MOVE]],
    ['every one moves and has dashes', [{ dash: 'dashed', word: ON }, { dash: 'dotted', word: ON }], [DASHES_MOVE, null]],
  ])('of several connectors: %s', (_told, pairs, read) => {
    const ids = ALL.slice(0, pairs.length)
    pairs.forEach((pair, at) => lay(ids[at], pair))
    expect(reads(part(...ids))).toEqual(read)
  })

  it('names its two choices by the row, and the sentence is the one paragraph of the row, straight behind the control', () => {
    lay(BELT, { dash: 'solid', word: ON })
    const look = part(BELT)
    const [row] = rows(look)
    expect(document.getElementById(group(look).getAttribute('aria-labelledby') ?? '')?.textContent).toBe(MOVING_DASHES)
    expect([...group(look).querySelectorAll('[role="radio"]')].map((each) => each.textContent)).toEqual([DASHES_STAND, DASHES_MOVE])
    expect([...row.querySelectorAll('p')].map((each) => each.textContent)).toEqual([NO_DASHES_TO_MOVE])
    expect(row.querySelector('.k-field__control')!.nextElementSibling).toBe(row.querySelector('.k-field__hint'))
  })

  it('says nothing and throws nothing for a reason that it has no sentence for', () => {
    expect(['no word', 'no glow', 'constructor', ''].map((reason) => standingSentence(reason as StandsByDrawing))).toEqual([undefined, undefined, undefined, undefined])
  })
})

describe('what a press on the row of moving dashes lays', () => {
  /** A glow, a width and the word of the plate on each, so that a press is seen to leave them. */
  function dress(...ids: ID[]): void {
    for (const id of ids) {
      change(id, (edge) => {
        edge.style.dash = 'dashed'
        edge.style.glow = 0.4
        edge.style.width = 3.25
        edge.style.textPlate = 'none'
      })
    }
  }
  const styles = (...ids: ID[]) => ids.map((id) => ({ ...line(id).style }))
  const keepsTheKey = (...ids: ID[]) => ids.map((id) => Object.hasOwn(line(id).style, 'animate'))

  it.each([
    ['one connector', [BELT]],
    ['four connectors', ALL],
  ])('On lays the word and Off takes the key off, one step of Undo a press, no other word of a style moved: %s', (_told, ids) => {
    dress(...ids)
    const [before, saved] = [styles(...ids), bytes()]
    const look = part(...ids)
    click(choice(look, DASHES_MOVE))
    expect([styles(...ids), lit(look), undoSteps()]).toEqual([before.map((style) => ({ ...style, animate: ON })), DASHES_MOVE, 1])
    click(choice(look, DASHES_STAND))
    expect([styles(...ids), ids.map((id) => Object.keys(line(id).style)), lit(look), undoSteps()]).toEqual([before, before.map((style) => Object.keys(style)), DASHES_STAND, 2])
    expect(bytes()).toBe(saved)
  })

  it('a press on the lit choice lays nothing and adds no step', () => {
    dress(BELT)
    const look = part(BELT)
    const saved = bytes()
    click(choice(look, DASHES_STAND))
    expect([bytes() === saved, undoSteps()]).toEqual([true, 0])
    click(choice(look, DASHES_MOVE))
    const moving = bytes()
    click(choice(look, DASHES_MOVE))
    expect([bytes() === moving, undoSteps()]).toEqual([true, 1])
  })

  it('On lays the word on a solid line among the selected too, and on all where they differ, in one step', () => {
    lay(BELT, { dash: 'dashed', word: SHOUTED })
    lay(HOIST, { dash: 'dotted', word: ON })
    const look = part(BELT, CHUTE, HOIST)
    click(choice(look, DASHES_MOVE))
    expect([words(BELT, CHUTE, HOIST), line(CHUTE).style.dash, undoSteps()]).toEqual([[ON, ON, ON], 'solid', 1])
  })

  it('Undo after On gives a word of a later copy back to the letter', () => {
    lay(BELT, { dash: 'dashed', word: LATER })
    const saved = bytes()
    const look = part(BELT)
    click(choice(look, DASHES_MOVE))
    expect(words(BELT)).toEqual([ON])
    act(() => useDoc.getState().undo())
    expect([words(BELT), bytes() === saved, lit(look)]).toEqual([[LATER], true, null])
  })

  it('the arrow keys choose as a press does', () => {
    dress(BELT, CHUTE)
    const look = part(BELT, CHUTE)
    key(choice(look, DASHES_STAND), 'ArrowRight')
    expect([words(BELT, CHUTE), lit(look), undoSteps()]).toEqual([[ON, ON], DASHES_MOVE, 1])
    key(choice(look, DASHES_MOVE), 'ArrowLeft')
    expect([keepsTheKey(BELT, CHUTE), lit(look), undoSteps()]).toEqual([[false, false], DASHES_STAND, 2])
  })

  it.each([
    ['On', DASHES_MOVE, ON],
    ['Off', DASHES_STAND, null],
  ])('%s leaves the style that an agent leaves by the same word through an operation', (_told, pressed, animate) => {
    lay(BELT, { dash: 'dashed', word: LATER })
    const byAnAgent = applyOps(useDoc.getState().doc, [{ op: 'updateConnector', connector: BELT, style: { animate } }]).doc.edges[BELT].style
    click(choice(part(BELT), pressed))
    expect([line(BELT).style, Object.keys(line(BELT).style)]).toEqual([byAnAgent, Object.keys(byAnAgent)])
  })
})

describe('showing the row of moving dashes writes nothing', () => {
  it.each(VIEWS.slice(0, 2))('selecting, showing and leaving each of the fifteen pairs leaves the drawing to the letter and no step of Undo: $name', ({ open }) => {
    const left: string[] = []
    for (const pair of PAIRS) {
      lay(BELT, pair)
      const saved = bytes()
      open(BELT)
      expect(rows(document).length, told(pair)).toBe(due(pair) ? 1 : 0)
      select({})
      unmountAll()
      forgetShapeOptions()
      if (bytes() !== saved || undoSteps() !== 0) left.push(told(pair))
    }
    expect(left).toEqual([])
  })
})

describe('the words of the row of moving dashes', () => {
  it('stand in a file that imports nothing', () => {
    expect(WORDS_SOURCE).toContain(MOVING_DASHES)
    expect(WORDS_SOURCE).not.toMatch(/\b(import|require|from)\b/)
  })

  it('a label of thirteen letters, two short choices, and two plain sentences of fifty and thirty-five letters at the most that end with a full stop', () => {
    expect([MOVING_DASHES.length, DASHES_STAND, DASHES_MOVE]).toEqual([13, 'Off', 'On'])
    expect([MOVEMENT_NOT_DRAWN.length <= 50, NO_DASHES_TO_MOVE.length <= 35]).toEqual([true, true])
    for (const sentence of [MOVEMENT_NOT_DRAWN, NO_DASHES_TO_MOVE]) expect(sentence).toMatch(/^[A-Z][a-z ]+\.$/)
  })
})

describe('the row of moving dashes in the simple interface', () => {
  let page: HTMLElement
  const pressed = () => [...page.querySelectorAll<HTMLButtonElement>('[data-testid="lean-pressed"] button')]

  beforeEach(() => {
    localStorage.clear()
    registerAllCommands()
    useUI.setState({ showUI: true, buildOnly: false, exporting: false, gesture: null, diagramTransition: null, toasts: [] })
    startShell('lean')
    folderHasCome()
    Element.prototype.scrollIntoView = () => {}
    lay(BELT, { dash: 'dashed', word: undefined })
    page = mount(
      <>
        <SelectionToolbar />
        <ToolLine />
      </>,
    )
    select({ edgeIds: [BELT] })
  })
  afterEach(() => {
    startShell(null)
    asWhereNoFolderCame()
  })

  it('a pressed dashed connector shows the words nowhere until its part of the line is opened by the person; opened, the row stands as in the bar', () => {
    expect([pressed().length > 0, document.body.textContent!.includes(MOVING_DASHES)]).toEqual([true, false])
    click(pressed().find((word) => word.textContent === PART_TITLE.colours)!)
    const open = document.querySelector<HTMLElement>(`.lean-part [data-part="${CONNECTOR_PART.line}"]`)!
    expect([rows(document).length, fromDashes(open, 3), reads(open)]).toEqual([1, [DASHES, MOVING_DASHES, FIRST_ROW_AFTER], [DASHES_STAND, null]])
    click(choice(open, DASHES_MOVE))
    expect([words(BELT), lit(open), document.querySelector('.lean-part') !== null]).toEqual([[ON], DASHES_MOVE, true])
  })
})
