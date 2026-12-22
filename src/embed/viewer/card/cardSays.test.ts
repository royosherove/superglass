import { describe, expect, it } from 'vitest'
import { createLayer, createNode } from '../../../model/defaults'
import { drawing, storeys, wire } from '../../../model/testing/drawing'
import type { ArchDocument, ID } from '../../../model/types'
import { loadedWith } from '../../../testing/imports'
import { TURNS_OR_BREAKS } from '../../../testing/strangersName'
import { headOf } from '../../../ui/whatIs/called'
import { stateSaid } from '../../../ui/whatIs/stateWords'
import { cardSays, WORDS_AT_MOST } from './cardSays'
import type { CardSays } from './cardSays'

/** What the card says of a shape that the drawing has. */
function said(doc: ArchDocument, shape: ID): CardSays {
  const says = cardSays(doc, shape)
  if (!says) throw new Error(`the drawing has no shape ${shape}`)
  return says
}

/** A kiln that twelve carts lead to, each by a connector that says its load; nothing leaves the kiln. */
function twelveCarts(): ArchDocument {
  const carts = Array.from({ length: 12 }, (_, at) => `cart ${String(at + 1).padStart(2, '0')}`)
  return drawing(['kiln', ...carts], carts.map((cart, at) => wire(`w${at}`, cart, 'kiln', `load ${at + 1}`)))
}

/** Every text of an answer, whatever it is said of. */
const textsOf = (says: unknown): string[] => (typeof says === 'string' ? [says] : says !== null && typeof says === 'object' ? Object.values(says).flatMap(textsOf) : [])

/* What a stranger may write into a drawing, made from the numbers of its marks: one that turns the direction, a letter of the tag block, a break of lines, markup. */
const TURN = String.fromCodePoint(0x202e)
const TAG_LETTER = String.fromCodePoint(0xe0041)
const MARKUP = `${String.fromCodePoint(0x3c)}img onerror=x${String.fromCodePoint(0x3e)}`
const hostile = (word: string): string => `${TURN}${MARKUP}${TAG_LETTER}${word}${String.fromCodePoint(0x2028)}${'z'.repeat(10_000)}`
const MARKS = new RegExp(`${TURNS_OR_BREAKS.source}|[\\u0000-\\u001f\\u007f]|[\\u{e0000}-\\u{e007f}]`, 'u')
const ADDRESS = ['https:', '', 'books.example', 'glazing'].join('/')
/** The colour of a box that a drawing of these rows makes. */
const BOX = drawing(['box'], []).nodes.box.style.fill

describe('what the card of an embedded diagram says of a shape', () => {
  it('says a box by its name alone, with the two sides of its map: what goes out has a tile, and a plain connector says nothing on it', () => {
    expect(said(drawing(['kiln', 'glaze'], [wire('w', 'kiln', 'glaze')]), 'kiln')).toEqual({
      name: 'kiln',
      kind: '',
      sentence: '',
      state: '',
      words: '',
      inside: null,
      map: { in: { head: 'Nothing comes in', tiles: [], more: '' }, out: { head: 'Goes out · 1', tiles: [{ id: 'glaze', name: 'glaze', colour: BOX, says: [], shown: true }], more: '' } },
    })
  })

  it('heads a shape and says its state as the card of the app does: name, kind and sentence of a shape of the Library, the state behind its word', () => {
    const doc = drawing(['kiln'], [])
    const shape = { ...createNode({ id: 'door', layerId: doc.layers[0].id, concept: 'gateway', label: 'Loading door' }), state: 'planned' }
    doc.nodes.door = shape
    const { name, kind, sentence, state } = said(doc, 'door')
    expect({ name, kind, sentence }).toEqual(headOf(shape))
    expect([kind, sentence].every((text) => text !== '')).toBe(true)
    expect(state).toBe(stateSaid(shape))
    expect(state).toBe('State: planned')
  })

  it('says the diagram inside a shape by its name and how many shapes it holds; inside it, a side with nothing says in which diagram', () => {
    expect(said(storeys(), 'b').inside).toEqual({ name: 'Inside b', shapes: '1 shape' })
    expect(said(storeys(), 'a').inside).toBeNull()
    expect(said(storeys(true), 'in').map.in.head).toBe('Nothing comes in within “Inside b”')
  })

  it('lists a side as the map of the app does: of twelve that come in, three as a person reads them and the rest behind one row; the empty side says so', () => {
    const { map } = said(twelveCarts(), 'kiln')
    expect(map.in).toEqual({
      head: 'Comes in · 12',
      tiles: [1, 2, 3].map((cart) => ({ id: `cart 0${cart}`, name: `cart 0${cart}`, colour: BOX, says: [`load ${cart}`], shown: true })),
      more: 'and 9 more',
    })
    expect(map.out).toEqual({ head: 'Nothing goes out', tiles: [], more: '' })
  })

  it('says of a neighbour on a layer whose eye is closed that it is not shown, in the words of the app', () => {
    const doc = drawing(['kiln'], [wire('w', 'store', 'kiln', 'clay')])
    doc.layers.push({ ...createLayer('Cellar', 1, 'cellar'), visible: false })
    doc.nodes.store = createNode({ id: 'store', layerId: 'cellar', kind: 'box', label: 'store' })
    expect(said(doc, 'kiln').map.in.tiles).toEqual([{ id: 'store', name: 'store', colour: BOX, says: ['On a hidden layer'], shown: false }])
  })

  it('hands on the colour of a neighbour where the drawing says it as six hex digits, and no other word in its place', () => {
    const doc = drawing(['kiln', 'glaze', 'store'], [wire('w1', 'kiln', 'glaze'), wire('w2', 'kiln', 'store')])
    doc.nodes.glaze.style = { ...doc.nodes.glaze.style, fill: '#3a7F0c' }
    doc.nodes.store.style = { ...doc.nodes.store.style, fill: 'url(//books.example/x)' as never }
    expect(BOX).toMatch(/^#[0-9a-f]{6}$/i)
    expect(said(doc, 'kiln').map.out.tiles.map(({ colour }) => colour)).toEqual(['#3a7F0c', ''])
  })

  it('hands on the text of a stranger as plain letters within bounds: one line, no mark that turns or hides, a link by its words and never by its address', () => {
    const doc = twelveCarts()
    doc.name = hostile('works')
    doc.layers[0].name = hostile('floor')
    doc.explanations = { why: { id: 'why', blocks: [{ block: 'text', runs: [{ text: hostile('fired twice, see ') }, { text: 'the glazing book', link: ADDRESS }] }] } }
    doc.nodes.kiln = { ...doc.nodes.kiln, label: hostile('kiln'), state: hostile('hot'), explainedBy: 'why', explodesTo: 'g' }
    doc.nodes['cart 01'] = { ...doc.nodes['cart 01'], label: hostile('cart') }
    doc.edges.w0 = { ...doc.edges.w0, label: hostile('load') }
    doc.diagrams = { g: { ...storeys().diagrams!.g_in, id: 'g', name: hostile('chamber') } }
    const says = said(doc, 'kiln')
    const texts = textsOf(says)
    expect(texts.filter((text) => MARKS.test(text))).toEqual([])
    expect(Math.max(...texts.map((text) => text.length))).toBeLessThanOrEqual(WORDS_AT_MOST)
    expect(says.words.length).toBe(WORDS_AT_MOST)
    expect([says.name, says.inside?.name, says.map.in.tiles[0].name, ...says.map.in.tiles[0].says].map((text) => text?.length)).toEqual([80, 80, 80, 80])
    // Markup is letters like any other: whoever shows the answer writes it as text.
    expect(says.name.startsWith(`${MARKUP}kiln z`)).toBe(true)
    expect(says.state.startsWith(`State: ${MARKUP}`)).toBe(true)
    expect(JSON.stringify(says)).not.toContain('books.example')
  })

  it('says a link in the words of a person by its words', () => {
    const doc = drawing(['kiln'], [])
    doc.explanations = { why: { id: 'why', blocks: [{ block: 'text', runs: [{ text: 'Fired twice, see ' }, { text: 'the glazing book', link: ADDRESS }, { text: '.' }] }] } }
    doc.nodes.kiln = { ...doc.nodes.kiln, explainedBy: 'why' }
    expect(said(doc, 'kiln').words).toBe('Fired twice, see the glazing book.')
  })

  it('answers the same for the same drawing, and leaves the drawing as it was', () => {
    const doc = twelveCarts()
    const before = JSON.stringify(doc)
    expect(cardSays(doc, 'kiln')).toEqual(cardSays(doc, 'kiln'))
    expect(JSON.stringify(doc)).toBe(before)
  })

  it('answers nothing for a shape that the drawing does not have, whatever its id', () => {
    const doc = twelveCarts()
    expect(cardSays(doc, 'gone')).toBeUndefined()
    expect(cardSays(doc, '__proto__')).toBeUndefined()
  })

  it('loads no store, no component and no package: it reads a drawing and asks nothing else', () => {
    const loaded = loadedWith('src/embed/viewer/card/cardSays.ts')
    expect([...loaded.packages.keys()]).toEqual([])
    expect(loaded.files.filter((file) => /\.tsx$|^src\/(store|remote|scene)\//.test(file))).toEqual([])
  })

  it('says a picture in the words of a person by what it shows and a list by its items, on one line', () => {
    const doc = drawing(['vat'], [])
    doc.explanations = {
      how: {
        id: 'how',
        blocks: [
          { block: 'text', runs: [{ text: 'Stirred by hand.' }] },
          { block: 'picture', src: 'vat.png', alt: 'the vat at noon' },
          { block: 'picture', alt: '' },
          { block: 'list', ordered: true, items: [[{ text: 'madder' }], [{ text: 'then ' }, { text: 'alum', strong: true }]] },
        ],
      },
    }
    doc.nodes.vat = { ...doc.nodes.vat, explainedBy: 'how' }
    expect(said(doc, 'vat').words).toBe('Stirred by hand. (picture: the vat at noon) (picture) madder then alum')
  })

  it('names a sticky note whose document begins with a fence by its first line of code as plain words, cut as every name', () => {
    const fence = '`'.repeat(3)
    const doc = drawing(['slip'], [])
    doc.nodes.slip = { ...doc.nodes.slip, kind: 'note', labelAs: 'markdown', label: `${fence}tally\n- plums **4** ${'z'.repeat(400)}\nfigs\n${fence}\n\nafter` }
    const { name } = said(doc, 'slip')
    expect(name).toBe(headOf(doc.nodes.slip).name)
    expect(name.startsWith('- plums **4** zzz')).toBe(true)
    expect(name).not.toContain(fence)
    expect(name).not.toContain('tally')
    expect(name.length).toBeLessThan(400)
  })

  it('has no words for a shape whose explanation is named by a word that every object has, nor for a name that the drawing does not hold', () => {
    const words = (explainedBy: string, explanations?: ArchDocument['explanations']): string => {
      const doc = drawing(['vat'], [])
      doc.nodes.vat = { ...doc.nodes.vat, explainedBy }
      if (explanations) doc.explanations = explanations
      return said(doc, 'vat').words
    }
    const how = { how: { id: 'how', blocks: [{ block: 'text' as const, runs: [{ text: 'Stirred by hand.' }] }] } }
    expect(['constructor', '__proto__', 'toString'].flatMap((name) => [words(name), words(name, {}), words(name, how)])).toEqual(Array(9).fill(''))
    expect([words('gone'), words('gone', how), words('how', how)]).toEqual(['', '', 'Stirred by hand.'])
  })
})
