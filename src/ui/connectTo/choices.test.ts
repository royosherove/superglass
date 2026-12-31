import { describe, expect, it } from 'vitest'
import { andMore } from '../../find/words'
import { conceptById, createDocument, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem } from '../../model/types'
import { itemsOf } from '../find/drawingItems'
import { choiceList, HANDS_ON, ITEMS_IN_DIALOG } from './choices'
import type { ConnectChoice, Listing } from './choices'
import { outOfReach } from './outOfReach'
import { ADD_INSTEAD, ADD_INSTEAD_HINT, ALREADY, alreadyLeads, NOT_TO_CHOOSE } from './words'
import type { Barred } from './words'

/**
 * The list of "Connect this shape to…" on a line of four shapes on the first layer and a reviewer on the second:
 * what each row says, and what typing makes of the list.
 */

function drawing(layers: 1 | 2 = 2): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Layer 1', 0, 'one'), createLayer('Layer 2', 1, 'two')].slice(0, layers)
  const nodes = [
    createNode({ id: 'triage', concept: 'triage-agent', layerId: 'one', x: 0, z: 0 }),
    createNode({ id: 'queue', concept: 'queue', layerId: 'one', x: 240, z: 0 }),
    createNode({ id: 'coding', concept: 'agent', layerId: 'one', x: 480, z: 0, label: 'Coding agent' }),
    createNode({ id: 'ci', concept: 'ci-pipeline', layerId: 'one', x: 720, z: 0, label: 'CI' }),
    createNode({ id: 'reviewer', concept: 'reviewer', layerId: layers === 2 ? 'two' : 'one', x: 960, z: 0, label: 'Reviewer' }),
  ]
  for (const node of nodes) doc.nodes[node.id] = node
  return doc
}

const others = (doc: ArchDocument, from: string): NodeItem[] => Object.values(doc.nodes).filter((node) => node.id !== from)
/** What the dialog lists of a drawing: these shapes, those of them that cannot be chosen, each with why. */
const listing = (doc: ArchDocument, shapes: readonly NodeItem[], barred: ReadonlyMap<string, Barred>): Listing => ({
  index: { items: itemsOf(doc).items.filter((item) => shapes.some((shape) => shape.id === item.id)) },
  barred,
  reasons: new Map(),
})
/** Its rows before anything is typed. */
const connectChoices = (doc: ArchDocument, shapes: readonly NodeItem[], barred: ReadonlyMap<string, Barred>): ConnectChoice[] => choiceList(listing(doc, shapes, barred), '').rows
/** Every listed shape can be chosen. */
const NONE: ReadonlyMap<string, Barred> = new Map()
/** These shapes cannot be chosen: a connector already leads to each from the reviewer. */
const joinedTo = (ids: string[]): Map<string, Barred> => new Map(ids.map((id) => [id, alreadyLeads('Reviewer', id)]))
/** The list for a connector from the reviewer, with those shapes already connected from it. */
const fromReviewer = (query = '', joined: string[] = []) => {
  const doc = drawing()
  return choiceList(listing(doc, others(doc, 'reviewer'), joinedTo(joined)), query)
}
const ids = (rows: ReadonlyArray<{ id: string }>) => rows.map((row) => row.id)

describe('the rows of "Connect this shape to…"', () => {
  it('are the other shapes as a person reads the diagram, the top layer first, each by its name', () => {
    const doc = drawing()
    const rows = connectChoices(doc, others(doc, 'coding'), NONE)
    expect(ids(rows)).toEqual(['reviewer', 'triage', 'queue', 'ci'])
    expect(rows.map((row) => row.name)).toEqual(['Reviewer', 'Triage agent', 'Queue', 'CI'])
  })

  it('say what the shape is and, in a diagram of several layers, the layer it stands on', () => {
    const doc = drawing()
    const [reviewer, , , ci] = connectChoices(doc, others(doc, 'coding'), NONE)
    expect(ci.hint).toBe(`${conceptById('ci-pipeline')!.name} · Layer 1`)
    expect(ci).toMatchObject({ kind: doc.nodes.ci.kind, fill: doc.nodes.ci.style.fill })
    // A shape that is called by what it is does not say it twice.
    expect(reviewer.hint).toBe('Layer 2')
  })

  it('name no layer in a diagram that has one', () => {
    const doc = drawing(1)
    const rows = connectChoices(doc, others(doc, 'reviewer'), NONE)
    expect(rows.map((row) => row.hint)).toEqual(['', '', conceptById('agent')!.name, conceptById('ci-pipeline')!.name])
  })

  it('say "Already connected" where a connector leads there from the shape in hand', () => {
    const doc = drawing()
    const rows = connectChoices(doc, others(doc, 'reviewer'), joinedTo(['ci']))
    expect(rows.find((row) => row.id === 'ci')).toMatchObject({ disabled: true, hint: ALREADY })
    expect(rows.filter((row) => row.disabled)).toHaveLength(1)
  })

  it('say why, in the place of what the shape is, where the keyboard cannot reach it', () => {
    const doc = drawing()
    const hidden = outOfReach('hidden', 'Reviewer', 'Layer 2')
    const rows = connectChoices(doc, Object.values(doc.nodes), new Map([['reviewer', hidden]]))
    expect(rows.find((row) => row.id === 'reviewer')).toMatchObject({ disabled: true, hint: 'On a hidden layer', barred: hidden })
    expect(rows.filter((row) => row.disabled)).toHaveLength(1)
  })
})

describe('the list of "Connect this shape to…" for what was typed', () => {
  it('with nothing typed lists every other shape and highlights the first', () => {
    const list = fromReviewer()
    expect(ids(list.rows)).toEqual(['triage', 'queue', 'coding', 'ci'])
    expect(list).toMatchObject({ free: 4, best: 0 })
    expect(list.sections).toHaveLength(1)
  })

  it('narrows by the name: "cod" finds Coding agent alone', () => {
    expect(ids(fromReviewer('cod').rows)).toEqual(['coding'])
  })

  it('narrows by what a shape is: "pipeline" finds the shape named CI', () => {
    expect(ids(fromReviewer('pipeline').rows)).toEqual(['ci'])
  })

  it('puts a name that begins with the word before one that holds it later, and of two as good the one read first', () => {
    expect(ids(fromReviewer('agent').rows)).toEqual(['triage', 'coding'])
    expect(ids(fromReviewer('coding agent').rows)[0]).toBe('coding')
  })

  it('lists the shapes already connected last, under their own heading, and never highlights one', () => {
    const list = fromReviewer('', ['triage'])
    expect(ids(list.rows)).toEqual(['queue', 'coding', 'ci', 'triage'])
    expect(list).toMatchObject({ free: 3, best: 0 })
    expect(list.sections.map((section) => section.title)).toEqual([undefined, NOT_TO_CHOOSE])
    expect(list.sections[1].rows).toEqual([{ entry: list.rows[3], index: 3 }])
  })

  it('highlights nothing where the only match is already connected, or where nothing matches', () => {
    expect(fromReviewer('triage', ['triage'])).toMatchObject({ free: 0, best: -1 })
    expect(fromReviewer('zebra')).toMatchObject({ rows: [], free: 0, best: -1, sections: [], taken: null })
  })
})

describe('a drawing of more shapes than a list can be walked through', () => {
  /** 230 shapes on one layer, N000 to N229. */
  function many(): ArchDocument {
    const doc = createDocument('Many')
    doc.layers = [createLayer('Layer 1', 0, 'one')]
    for (let n = 0; n < 230; n++) doc.nodes[`n${n}`] = createNode({ id: `n${n}`, concept: 'queue', layerId: 'one', x: (n % 20) * 200, z: Math.floor(n / 20) * 160, label: `N${String(n).padStart(3, '0')}` })
    return doc
  }

  it.each(['', 'n'])('draws two hundred rows at the most for “%s”, and says how many more there are', (query) => {
    const doc = many()
    const list = choiceList(listing(doc, Object.values(doc.nodes), NONE), query)
    expect(list.rows).toHaveLength(ITEMS_IN_DIALOG)
    expect(list).toMatchObject({ free: 200, more: 30 })
    expect(andMore(list.more)).toBe('and 30 more: type more of the name')
  })

  it('says of no more where every shape found is drawn', () => {
    const doc = many()
    expect(choiceList(listing(doc, Object.values(doc.nodes), NONE), 'n00').more).toBe(0)
  })
})

describe('the very name of a shape that is already connected', () => {
  /** The list for a connector from the reviewer in a drawing that also has a "Post to CI"; CI is already connected. */
  const withPostToCi = (query: string, more: NodeItem[] = []) => {
    const doc = drawing()
    for (const node of [createNode({ id: 'post', concept: 'agent', layerId: 'one', x: 0, z: 240, label: 'Post to CI' }), ...more]) doc.nodes[node.id] = node
    return choiceList(listing(doc, others(doc, 'reviewer'), joinedTo(['ci'])), query)
  }

  it('chooses nothing, though another shape holds the word: Enter must not take that one', () => {
    const list = withPostToCi('ci')
    // "Post to CI" holds the word ("Coding agent" only its two letters, apart: no match); the shape that IS called CI stands last, greyed.
    expect(ids(list.rows)).toEqual(['post', 'ci'])
    expect(list).toMatchObject({ free: 1, best: -1 })
    expect(list.taken?.id).toBe('ci')
  })

  it('is the same name whatever the case of its letters and the spaces round it', () => {
    expect(withPostToCi('  Ci ').taken?.id).toBe('ci')
  })

  it('is not in the way while the name is only begun, nor where it holds more than was typed', () => {
    expect(withPostToCi('c')).toMatchObject({ best: 0, taken: null })
    expect(withPostToCi('post to ci')).toMatchObject({ best: 0, taken: null })
  })

  it('gives way to a shape of the same name that can be chosen', () => {
    const twin = createNode({ id: 'twin', concept: 'ci-pipeline', layerId: 'one', x: 0, z: 480, label: 'CI' })
    const list = withPostToCi('ci', [twin])
    expect(list.rows[list.best].id).toBe('twin')
    expect(list.taken).toBeNull()
  })
})

describe('the very name of a shape the keyboard cannot reach', () => {
  /** Every shape of the drawing and a "Reviewer approves" beside them; the reviewer's layer has faded with the zoom. */
  const withFadedReviewer = (query: string) => {
    const doc = drawing()
    doc.nodes.approves = createNode({ id: 'approves', concept: 'agent', layerId: 'one', x: 0, z: 240, label: 'Reviewer approves' })
    return choiceList(listing(doc, Object.values(doc.nodes), new Map([['reviewer', outOfReach('faded', 'Reviewer', 'Layer 2')]])), query)
  }

  it('is listed, greyed, and chooses nothing: Enter must not take the shape whose name holds the word', () => {
    const list = withFadedReviewer('reviewer')
    expect(ids(list.rows)).toEqual(['approves', 'reviewer'])
    expect(list).toMatchObject({ free: 1, best: -1 })
    expect(list.taken?.barred?.row).toBe('On a layer the zoom has faded')
  })

  it('is listed while its name is only begun, under the shape that can be chosen', () => {
    const list = withFadedReviewer('rev')
    expect(ids(list.rows)).toEqual(['approves', 'reviewer'])
    expect(list).toMatchObject({ free: 1, best: 0, taken: null })
  })
})

describe('the row that hands what was typed to another list', () => {
  const SAYS = { name: ADD_INSTEAD, hint: ADD_INSTEAD_HINT }
  /** Every shape of the drawing; the reviewer is on a hidden layer. `handsOn`: whether the dialog has the row. */
  const withHiddenReviewer = (query: string, handsOn = true) => {
    const doc = drawing()
    return choiceList(listing(doc, Object.values(doc.nodes), new Map([['reviewer', outOfReach('hidden', 'Reviewer', 'Layer 2')]])), query, handsOn ? SAYS : undefined)
  }

  it('is in no list that was not handed one: the keys walk the shapes that can be chosen alone', () => {
    const list = withHiddenReviewer('', false)
    expect(ids(list.rows)).toEqual(['triage', 'queue', 'coding', 'ci', 'reviewer'])
    expect(list).toMatchObject({ free: 4, walked: 4, handsOn: -1, none: false })
    expect(withHiddenReviewer('zebra', false)).toMatchObject({ rows: [], walked: 0, handsOn: -1, best: -1, none: true })
  })

  it('is drawn last, under the shapes that cannot be chosen, and the keys reach it after the last shape that can', () => {
    const list = withHiddenReviewer('')
    expect(ids(list.rows)).toEqual(['triage', 'queue', 'coding', 'ci', HANDS_ON, 'reviewer'])
    expect(list).toMatchObject({ free: 4, walked: 5, handsOn: 4, best: 0, none: false })
    expect(list.rows[4]).toMatchObject({ name: ADD_INSTEAD, hint: ADD_INSTEAD_HINT })
    expect(list.rows[4].disabled).toBeUndefined()
    expect(list.sections.map((section) => section.rows.map((row) => row.index))).toEqual([[0, 1, 2, 3], [5], [4]])
    expect(list.sections.map((section) => section.title)).toEqual([undefined, NOT_TO_CHOOSE, undefined])
  })

  it('is lit only where what was typed finds no shape at all', () => {
    expect(withHiddenReviewer('cod')).toMatchObject({ free: 1, walked: 2, handsOn: 1, best: 0, none: false })
    expect(withHiddenReviewer('zebra')).toMatchObject({ free: 0, walked: 1, handsOn: 0, best: 0, none: true, taken: null })
    expect(ids(withHiddenReviewer('zebra').rows)).toEqual([HANDS_ON])
  })

  it('is not lit where the typing finds a shape that cannot be chosen: something on the drawing has the name', () => {
    expect(withHiddenReviewer('rev')).toMatchObject({ free: 0, walked: 1, handsOn: 0, best: -1, none: false, taken: null })
    const named = withHiddenReviewer('reviewer')
    expect(named).toMatchObject({ free: 0, walked: 1, handsOn: 0, best: -1, none: false })
    expect(named.taken?.id).toBe('reviewer')
  })
})
