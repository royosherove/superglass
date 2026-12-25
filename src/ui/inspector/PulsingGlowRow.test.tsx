// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../../api/ops'
import { registerAllCommands } from '../../commands/defs'
import { hasDashes, standsByDrawing } from '../../look/dashesTravel'
import type { StandsByDrawing } from '../../look/dashesTravel'
import { glowOf } from '../../look/glow'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { withSankey } from '../../model/sankey'
import { budget, sankeyRecord } from '../../model/testing/sankeys'
import type { ArchDocument, DashStyle, EdgeItem, EdgeStyle, ID } from '../../model/types'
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
import { DASHES_MOVE, DASHES_STAND, MOVEMENT_NOT_DRAWN, MOVING_DASHES } from './movingDashesWords'
import { DASHES_TRAVEL, GLOW_PULSES } from './oneMovementWord'
import MOVEMENT_SOURCE from './oneMovementWord.ts?raw'
import { DASHES } from './options'
import { PART_TITLE } from './partNames'
import { unpulsedSentence } from './PulsingGlowRow'
import { NO_GLOW_TO_PULSE, PULSE_OFF, PULSE_ON, PULSING_GLOW } from './pulsingGlowWords'
import WORDS_SOURCE from './pulsingGlowWords.ts?raw'

/*
 * The row of a connector's look that makes its glow pulse or stand, beside the row of its dashes: where each of
 * the two stands, what each lights, what a press lays, that showing them writes nothing, and the sentence of a
 * line with no glow, in the right bar, in the dialog of a connector's options, as the one mount of the part
 * draws it and in the simple interface, on the real stores.
 */

const MARCH = 'march'
const PULSE = 'pulse'
const SHOUTED = 'PULSE'
const LATER = 'sway'
/** What a connector may say of its movement: nothing, the words of the two rows, and two that neither row lays. */
const WORDS: Array<string | undefined> = [undefined, MARCH, SHOUTED, LATER, PULSE]
const DASHINGS: DashStyle[] = ['solid', 'dashed', 'dotted']
const LIT = 0.55
/** What a connector may say of its glow: nothing, a glow of nought, and one inside the bounds. */
const GLOWS: Array<number | undefined> = [undefined, 0, LIT]
interface Triple {
  dash: DashStyle
  word: string | undefined
  glow: number | undefined
}
const TRIPLES: Triple[] = DASHINGS.flatMap((dash) => WORDS.flatMap((word) => GLOWS.map((glow) => ({ dash, word, glow }))))
const told = ({ dash, word, glow }: Triple): string => `${dash}, ${word ?? 'no word'}, ${glow === undefined ? 'no glow' : `a glow of ${glow}`}`
const TOLD: Array<[string, Triple]> = TRIPLES.map((triple) => [told(triple), triple])
/** Where each row is due: asked of the modules that the rows ask. */
const pulseDue = ({ word, glow }: Pick<Triple, 'word'> & { glow: unknown }): boolean => glowOf({ glow } as EdgeStyle) > 0 || word === PULSE
const dashesDue = ({ dash, word }: Triple): boolean => hasDashes(dash) || (word !== undefined && word !== PULSE)

const TOW = 'quay-crane'
const SLING = 'crane-barge'
const SKID = 'barge-depot'
const RAIL = 'quay-depot'
const ALL = [TOW, SLING, SKID, RAIL]
const FIRST_ROW_AFTER = 'Trusts'
/** A bound of its own for a row that mounts a view for every triple. */
const MANY_MOUNTS = 120_000

/** Four shapes of a harbour and four connectors between them, each solid, with no glow and no word. */
function harbour(): ArchDocument {
  const made = createDocument('Harbour')
  const layerId = made.layers[0].id
  for (const [at, id] of ['quay', 'crane', 'barge', 'depot'].entries()) made.nodes[id] = createNode({ id, layerId, kind: 'box', x: at * 380, z: 0, label: id })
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
/** Lays a triple on a connector as a file would hold it: no key where no word or no glow is said. */
function lay(id: ID, { dash, word, glow }: Triple): void {
  change(id, (edge) => {
    edge.style.dash = dash
    if (word === undefined) delete edge.style.animate
    else edge.style.animate = word
    if (glow === undefined) delete edge.style.glow
    else edge.style.glow = glow
  })
}
const select = (selection: { nodeIds?: ID[]; edgeIds?: ID[] }): void => act(() => useUI.getState().select({ nodeIds: [], edgeIds: [], ...selection }))

const labels = (root: ParentNode) => [...root.querySelectorAll('.k-field__label')].map((label) => label.textContent)
/** The names of the rows from Dashes on, as many as asked. */
const fromDashes = (root: ParentNode, count: number) => labels(root).slice(labels(root).indexOf(DASHES), labels(root).indexOf(DASHES) + count)

/** One of the two rows, found by its name. */
function rowNamed(name: string) {
  const all = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.k-field')].filter((field) => field.querySelector('.k-field__label')?.textContent === name)
  const group = (root: ParentNode): HTMLElement => all(root)[0].querySelector<HTMLElement>('[role="radiogroup"]')!
  const choice = (root: ParentNode, said: string): HTMLElement => [...group(root).querySelectorAll<HTMLElement>('[role="radio"]')].find((each) => each.textContent === said)!
  const lit = (root: ParentNode): string | null => group(root).querySelector('[role="radio"][aria-checked="true"]')?.textContent ?? null
  const hint = (root: ParentNode): string | null => all(root)[0].querySelector('.k-field__hint')?.textContent ?? null
  /** What the row reads: the lit choice, or none, and its hint; nothing where the row does not stand. */
  const reads = (root: ParentNode) => (all(root).length === 0 ? null : [lit(root), hint(root)])
  return { all, group, choice, lit, hint, reads }
}
const glowRow = rowNamed(PULSING_GLOW)
const dashRow = rowNamed(MOVING_DASHES)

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

/** The names that are due from Dashes on for a triple: the rows that stand, in their order, then the next row. */
const namesDue = (triple: Triple): string[] => [DASHES, ...(dashesDue(triple) ? [MOVING_DASHES] : []), ...(pulseDue(triple) ? [PULSING_GLOW] : []), FIRST_ROW_AFTER]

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

describe.each(VIEWS)('where the rows of moving dashes and of a pulsing glow stand, in $name', ({ open }) => {
  it.each(TOLD)('the glow row once where the line glows or says pulse, the dashes row where it has dashes or says another word, in their order under the dashes: %s', (_told, triple) => {
    lay(TOW, triple)
    const look = open(TOW)
    expect([glowRow.all(document).length, dashRow.all(document).length]).toEqual([pulseDue(triple) ? 1 : 0, dashesDue(triple) ? 1 : 0])
    expect(fromDashes(look, namesDue(triple).length)).toEqual(namesDue(triple))
  })
})

describe('where the row of a pulsing glow stands', () => {
  it.each([VIEWS[0], VIEWS[2]])('once for several connectors of which one glows, straight under the dashes: $name', ({ open }) => {
    lay(SLING, { dash: 'solid', word: undefined, glow: LIT })
    const look = open(TOW, SLING, SKID)
    expect([glowRow.all(document).length, fromDashes(look, 3)]).toEqual([1, [DASHES, PULSING_GLOW, FIRST_ROW_AFTER]])
  })

  it('the glow row in twenty-one of the forty-five triples and the dashes row in thirty-nine', () => {
    expect([TRIPLES.length, TRIPLES.filter(pulseDue).length, TRIPLES.filter(dashesDue).length]).toEqual([45, 21, 39])
    expect(TRIPLES.filter((triple) => !dashesDue(triple)).map(({ dash, word }) => `${dash}, ${word ?? 'no word'}`)).toEqual(Array.from({ length: 3 }, () => 'solid, no word').concat(Array.from({ length: 3 }, () => `solid, ${PULSE}`)))
  })

  it('not while a shape is selected too, and not for a band of a Sankey that glows and says pulse', () => {
    lay(TOW, { dash: 'solid', word: PULSE, glow: LIT })
    const bar = mount(<Inspector />)
    select({ nodeIds: ['quay'], edgeIds: [TOW] })
    expect(glowRow.all(bar)).toEqual([])
    select({ edgeIds: [TOW] })
    expect(glowRow.all(bar).length).toBe(1)
    const flows = withSankey(budget(), { ...sankeyRecord(), unit: 'crates' })
    const band = Object.keys(flows.edges)[0]
    act(() => useDoc.getState().setDocument(flows))
    lay(band, { dash: 'solid', word: PULSE, glow: LIT })
    select({ edgeIds: [band] })
    expect([bar.querySelector(`[data-part~="${CONNECTOR_PART.line}"]`) !== null, glowRow.all(bar)]).toEqual([true, []])
  })
})

/** The sentence that is due under the glow row of a triple: asked of the module that the row asks. */
function glowSentenceDue({ dash, word, glow }: Triple): string | null {
  const reason = word === undefined ? null : standsByDrawing({ dash, animate: word, glow })
  return (reason && unpulsedSentence(reason)) ?? null
}
/** The sentence that is due under the dashes row of a triple, by the table of that row. */
function dashSentenceDue({ dash, word, glow }: Triple): string | null {
  const reason = word === undefined ? null : standsByDrawing({ dash, animate: word, glow })
  return (reason && standingSentence(reason)) ?? null
}
/** What each row reads of one connector: Off where it says no word or the word of the other row, On for its own, else no choice. */
const glowReadDue = (triple: Triple) => (pulseDue(triple) ? [triple.word === PULSE ? PULSE_ON : triple.word === undefined || triple.word === MARCH ? PULSE_OFF : null, glowSentenceDue(triple)] : null)
const dashReadDue = (triple: Triple) => (dashesDue(triple) ? [triple.word === MARCH ? DASHES_MOVE : triple.word === undefined || triple.word === PULSE ? DASHES_STAND : null, dashSentenceDue(triple)] : null)

describe('what the two rows read', () => {
  it.each(TOLD)('each On only for its own word, Off for no word and for the word of the other row, else no choice; each with the sentence of its own table: %s', (_told, triple) => {
    lay(TOW, triple)
    const look = part(TOW)
    expect([glowRow.reads(look), dashRow.reads(look)]).toEqual([glowReadDue(triple), dashReadDue(triple)])
  })

  const glowing = (word: string | undefined, dash: DashStyle = 'dashed'): Triple => ({ dash, word, glow: LIT })
  it.each<[string, Triple[], Array<string | null>, Array<string | null>]>([
    ['one pulses and one says no word', [glowing(PULSE), glowing(undefined)], [null, 'Mixed'], [DASHES_STAND, null]],
    ['one pulses and one marches', [glowing(PULSE), glowing(MARCH)], [null, 'Mixed'], [null, 'Mixed']],
    ['two pulse and one of them has no glow', [glowing(PULSE), { dash: 'dashed', word: PULSE, glow: undefined }], [PULSE_ON, NO_GLOW_TO_PULSE], [DASHES_STAND, null]],
    ['a word of a later copy beside one that pulses', [glowing(LATER), glowing(PULSE)], [null, 'Mixed'], [null, 'Mixed']],
    ['every one the same word of a later copy, on glowing lines', [glowing(LATER), glowing(LATER, 'dotted')], [null, null], [null, MOVEMENT_NOT_DRAWN]],
    ['one says no word and one marches', [glowing(undefined), glowing(MARCH)], [PULSE_OFF, null], [null, 'Mixed']],
  ])('of several connectors: %s', (_told, triples, glowReads, dashReads) => {
    const ids = ALL.slice(0, triples.length)
    triples.forEach((triple, at) => lay(ids[at], triple))
    const look = part(...ids)
    expect([glowRow.reads(look), dashRow.reads(look)]).toEqual([glowReads, dashReads])
  })
})

describe('the sentence of a line with no glow', () => {
  it('is due in exactly the six triples that say pulse and stand for want of a glow, and never under the dashes row', () => {
    const wantGlow = TRIPLES.filter(({ dash, word, glow }) => word !== undefined && standsByDrawing({ dash, animate: word, glow }) === 'no glow')
    expect([wantGlow.length, TRIPLES.filter((triple) => glowSentenceDue(triple) === NO_GLOW_TO_PULSE).map(told)]).toEqual([6, wantGlow.map(told)])
    expect(TRIPLES.filter((triple) => dashSentenceDue(triple) === NO_GLOW_TO_PULSE)).toEqual([])
    for (const triple of wantGlow) {
      lay(TOW, triple)
      const look = part(TOW)
      expect([glowRow.hint(look), dashRow.reads(look)?.[1] ?? null], told(triple)).toEqual([NO_GLOW_TO_PULSE, null])
      unmountAll()
    }
  })

  it('says nothing and throws nothing for a reason that it has no sentence for', () => {
    expect(['no word', 'word not drawn', 'no dashes', 'toString', ''].map((reason) => unpulsedSentence(reason as StandsByDrawing))).toEqual([undefined, undefined, undefined, undefined, undefined])
    expect(unpulsedSentence('no glow')).toBe(NO_GLOW_TO_PULSE)
  })

  it('is the one paragraph of the row, straight behind the control, and the two choices are named by the row', () => {
    lay(TOW, { dash: 'solid', word: PULSE, glow: undefined })
    const look = part(TOW)
    const [row] = glowRow.all(look)
    expect(document.getElementById(glowRow.group(look).getAttribute('aria-labelledby') ?? '')?.textContent).toBe(PULSING_GLOW)
    expect([...glowRow.group(look).querySelectorAll('[role="radio"]')].map((each) => each.textContent)).toEqual([PULSE_OFF, PULSE_ON])
    expect([...row.querySelectorAll('p')].map((each) => each.textContent)).toEqual([NO_GLOW_TO_PULSE])
    expect(row.querySelector('.k-field__control')!.nextElementSibling).toBe(row.querySelector('.k-field__hint'))
  })
})

/** A glow, a width, dashes and the word of the plate on each, so that both rows stand and a press is seen to leave them. */
function dress(...ids: ID[]): void {
  for (const id of ids) {
    change(id, (edge) => {
      edge.style.dash = 'dotted'
      edge.style.glow = LIT
      edge.style.width = 2.75
      edge.style.textPlate = 'none'
    })
  }
}
const say = (id: ID, word: string): void => change(id, (edge) => void (edge.style.animate = word))
const styles = (...ids: ID[]) => ids.map((id) => ({ ...line(id).style }))
const keys = (...ids: ID[]) => ids.map((id) => Object.keys(line(id).style))

describe('what a press on the row of a pulsing glow lays', () => {
  it.each([
    ['one connector', [TOW]],
    ['four connectors', ALL],
  ])('On lays the word and Off takes the key off, one step of Undo a press, no other word of a style moved: %s', (_told, ids) => {
    dress(...ids)
    const [before, keysBefore, saved] = [styles(...ids), keys(...ids), bytes()]
    const look = part(...ids)
    click(glowRow.choice(look, PULSE_ON))
    expect([styles(...ids), glowRow.lit(look), undoSteps()]).toEqual([before.map((style) => ({ ...style, animate: PULSE })), PULSE_ON, 1])
    click(glowRow.choice(look, PULSE_OFF))
    expect([styles(...ids), keys(...ids), glowRow.lit(look), undoSteps()]).toEqual([before, keysBefore, PULSE_OFF, 2])
    expect(bytes()).toBe(saved)
  })

  it('On of one row over the word of the other leaves one word in one step, and the other row reads Off', () => {
    dress(TOW)
    say(TOW, MARCH)
    const look = part(TOW)
    click(glowRow.choice(look, PULSE_ON))
    expect([words(TOW), undoSteps(), glowRow.lit(look), dashRow.lit(look)]).toEqual([[PULSE], 1, PULSE_ON, DASHES_STAND])
    click(dashRow.choice(look, DASHES_MOVE))
    expect([words(TOW), undoSteps(), glowRow.lit(look), dashRow.lit(look)]).toEqual([[MARCH], 2, PULSE_OFF, DASHES_MOVE])
  })

  it.each([
    ['the dashes row', dashRow, DASHES_STAND, [undefined, PULSE]],
    ['the glow row', glowRow, PULSE_OFF, [MARCH, undefined]],
  ])('Off of %s, with a line that marches and one that pulses selected, takes its own word off and leaves the other, in one step', (_told, row, off, left) => {
    dress(TOW, SLING)
    say(TOW, MARCH)
    say(SLING, PULSE)
    click(row.choice(part(TOW, SLING), off))
    expect([words(TOW, SLING), undoSteps()]).toEqual([left, 1])
  })

  it('a press on the lit choice lays nothing and adds no step, so Off of the dashes row never ends a pulse', () => {
    dress(TOW)
    say(TOW, PULSE)
    const look = part(TOW)
    const saved = bytes()
    click(dashRow.choice(look, DASHES_STAND))
    click(glowRow.choice(look, PULSE_ON))
    expect([dashRow.lit(look), words(TOW), bytes() === saved, undoSteps()]).toEqual([DASHES_STAND, [PULSE], true, 0])
  })

  it('Undo after On gives a word of a later copy back to the letter', () => {
    dress(TOW)
    say(TOW, LATER)
    const saved = bytes()
    const look = part(TOW)
    click(glowRow.choice(look, PULSE_ON))
    expect(words(TOW)).toEqual([PULSE])
    act(() => useDoc.getState().undo())
    expect([words(TOW), bytes() === saved, glowRow.lit(look)]).toEqual([[LATER], true, null])
  })

  it('the arrow keys choose as a press does', () => {
    dress(TOW, SLING)
    const look = part(TOW, SLING)
    key(glowRow.choice(look, PULSE_OFF), 'ArrowRight')
    expect([words(TOW, SLING), glowRow.lit(look), undoSteps()]).toEqual([[PULSE, PULSE], PULSE_ON, 1])
    key(glowRow.choice(look, PULSE_ON), 'ArrowLeft')
    expect([[TOW, SLING].map((id) => Object.hasOwn(line(id).style, 'animate')), glowRow.lit(look), undoSteps()]).toEqual([[false, false], PULSE_OFF, 2])
  })
})

describe('what the hand lays is what an operation lays', () => {
  const ROWS = [
    { name: 'the dashes row', row: dashRow, own: MARCH, other: PULSE, on: DASHES_MOVE, off: DASHES_STAND },
    { name: 'the glow row', row: glowRow, own: PULSE, other: MARCH, on: PULSE_ON, off: PULSE_OFF },
  ]
  /** The style of a connector after an agent lays or takes off the word through the operation. */
  const byAnAgent = (id: ID, animate: string | null): EdgeStyle => applyOps(useDoc.getState().doc, [{ op: 'updateConnector', connector: id, style: { animate } }]).doc.edges[id].style
  const asLaid = (style: EdgeStyle) => [style, Object.keys(style)]

  describe.each(ROWS)('$name', ({ row, own, other, on, off }) => {
    it.each([
      ['the word of the other row', other],
      ['another word', LATER],
      ['no word', undefined],
    ])('On, on a line that said %s, leaves the style of the operation with the word of the row, keys in their order', (_told, said) => {
      dress(TOW)
      if (said !== undefined) say(TOW, said)
      const agent = byAnAgent(TOW, own)
      click(row.choice(part(TOW), on))
      expect(asLaid(line(TOW).style)).toEqual(asLaid(agent))
    })

    it.each([
      ['the word of the row', own],
      ['another word', LATER],
    ])('Off, on a line that said %s, leaves the style of the operation that takes the word off', (_told, said) => {
      dress(TOW)
      say(TOW, said)
      const agent = byAnAgent(TOW, null)
      click(row.choice(part(TOW), off))
      expect(asLaid(line(TOW).style)).toEqual(asLaid(agent))
    })

    it('Off is lit on a line that says the word of the other row, and a press lays nothing and adds no step', () => {
      dress(TOW)
      say(TOW, other)
      const look = part(TOW)
      const saved = bytes()
      expect(row.lit(look)).toBe(off)
      click(row.choice(look, off))
      expect([bytes() === saved, undoSteps()]).toEqual([true, 0])
    })

    it('Off leaves a line that says the word of the other row to the letter, while its neighbour loses the word as by the operation on it alone', () => {
      dress(TOW, SLING)
      say(TOW, other)
      say(SLING, own)
      const [kept, agent] = [asLaid({ ...line(TOW).style }), byAnAgent(SLING, null)]
      click(row.choice(part(TOW, SLING), off))
      expect([asLaid(line(TOW).style), asLaid(line(SLING).style), undoSteps()]).toEqual([kept, asLaid(agent), 1])
    })
  })
})

describe('showing the two rows writes nothing', () => {
  /** A glow that is a text and one far over the bound, as a store may hold them: laid past the types. */
  const ODD_GLOWS: unknown[] = ['bright', 1e308]

  it.each(VIEWS.slice(0, 2))(
    'selecting, showing and leaving each of the forty-five triples, a glow that is a text and one far over the bound, leaves the drawing to the letter and no step of Undo: $name',
    ({ open }) => {
      const left: string[] = []
      const shown = (name: string, due: boolean, lay: () => void) => {
        lay()
        const saved = bytes()
        open(TOW)
        expect(glowRow.all(document).length, name).toBe(due ? 1 : 0)
        select({})
        unmountAll()
        forgetShapeOptions()
        if (bytes() !== saved || undoSteps() !== 0) left.push(name)
      }
      for (const triple of TRIPLES) shown(told(triple), pulseDue(triple), () => lay(TOW, triple))
      for (const glow of ODD_GLOWS) {
        shown(`a glow of ${String(glow)}`, pulseDue({ word: undefined, glow }), () => {
          lay(TOW, { dash: 'solid', word: undefined, glow: undefined })
          change(TOW, (edge) => void ((edge.style as { glow?: unknown }).glow = glow))
        })
      }
      expect(left).toEqual([])
    },
    MANY_MOUNTS,
  )
})

describe('the words of the row of a pulsing glow', () => {
  it('stand in a file that imports nothing, and the two words of movement in a file that imports types alone', () => {
    expect(WORDS_SOURCE).toContain(PULSING_GLOW)
    expect(WORDS_SOURCE).not.toMatch(/\b(import|require|from)\b/)
    expect(MOVEMENT_SOURCE.split('\n').filter((each) => /^\s*(import|export .* from)\b/.test(each))).toEqual(["import type { EdgeItem, EdgeStyle, ID } from '../../model/types'"])
    expect([DASHES_TRAVEL, GLOW_PULSES]).toEqual([MARCH, PULSE])
  })

  it('a label of twelve letters, two short choices, and one plain sentence of forty-one letters at the most that ends with a full stop', () => {
    expect([PULSING_GLOW.length, PULSE_OFF, PULSE_ON]).toEqual([12, 'Off', 'On'])
    expect(NO_GLOW_TO_PULSE.length).toBeLessThanOrEqual(41)
    expect(NO_GLOW_TO_PULSE).toMatch(/^[A-Z][a-z ]+\.$/)
  })
})

describe('the row of a pulsing glow in the simple interface', () => {
  let page: HTMLElement
  const pressed = () => [...page.querySelectorAll<HTMLButtonElement>('[data-testid="lean-pressed"] button')]

  beforeEach(() => {
    localStorage.clear()
    registerAllCommands()
    useUI.setState({ showUI: true, buildOnly: false, exporting: false, gesture: null, diagramTransition: null, toasts: [] })
    startShell('lean')
    folderHasCome()
    Element.prototype.scrollIntoView = () => {}
    lay(TOW, { dash: 'solid', word: undefined, glow: LIT })
    page = mount(
      <>
        <SelectionToolbar />
        <ToolLine />
      </>,
    )
    select({ edgeIds: [TOW] })
  })
  afterEach(() => {
    startShell(null)
    asWhereNoFolderCame()
  })

  it('a pressed glowing connector shows the words nowhere until its part of the line is opened by the person; opened, the row stands as in the bar and a press takes', () => {
    expect([pressed().length > 0, document.body.textContent!.includes(PULSING_GLOW)]).toEqual([true, false])
    click(pressed().find((word) => word.textContent === PART_TITLE.colours)!)
    const open = document.querySelector<HTMLElement>(`.lean-part [data-part="${CONNECTOR_PART.line}"]`)!
    expect([glowRow.all(document).length, fromDashes(open, 3), glowRow.reads(open)]).toEqual([1, [DASHES, PULSING_GLOW, FIRST_ROW_AFTER], [PULSE_OFF, null]])
    click(glowRow.choice(open, PULSE_ON))
    expect([words(TOW), glowRow.lit(open), document.querySelector('.lean-part') !== null]).toEqual([[PULSE], PULSE_ON, true])
  })
})
