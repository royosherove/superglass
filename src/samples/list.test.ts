import { describe, expect, it } from 'vitest'
import { loadedWith } from '../testing/imports'
import { BLANK, exampleCards, exampleTabs, START } from './browser/catalog'
import { summaryText } from './browser/summary'
import { loadSample, SAMPLES } from './index'
import { exampleCalled, exampleDocument, exampleHolds, examples } from './list'

/** The list of the examples that come with the app: the cards of the examples browser, for a door that is not the page. */

const cards = exampleCards().filter((card) => card.id !== BLANK)
const FOR_TESTS = SAMPLES.filter((sample) => sample.unlisted).map((sample) => sample.id)

describe('the list of examples', () => {
  it('holds the examples that have a card in the examples browser: the same ids in the same order, each with the same name and sentence', () => {
    expect(examples().length).toBeGreaterThan(10)
    expect(examples().map(({ id, name, description }) => ({ id, name, description }))).toEqual(cards.map(({ id, name, description }) => ({ id, name, description })))
  })

  it('names the kind of each example as the tab that holds its card is named', () => {
    const tabOf = new Map(exampleTabs().filter((tab) => tab.id !== START).flatMap((tab) => tab.cards.map((card) => [card.id, tab.name] as const)))
    for (const example of examples()) expect([example.id, example.category]).toEqual([example.id, tabOf.get(example.id)])
  })

  it('leaves out every diagram that is kept for tests', () => {
    expect(FOR_TESTS).toContain('tiny')
    for (const id of FOR_TESTS) expect([id, exampleCalled(id)]).toEqual([id, undefined])
  })

  it('finds an example by its id to the letter, and by no other text', () => {
    for (const example of examples()) expect(exampleCalled(example.id)).toEqual(example)
    const [{ id, name }] = examples()
    for (const text of ['', '.', '..', name, id.toUpperCase(), `${id}/`, `./${id}`, ` ${id}`, `${id} `, `../${id}`, `${id}.superglass.json`, 'toString', '__proto__']) expect([text, exampleCalled(text)]).toEqual([text, undefined])
  })

  it.each(examples())('counts what $id holds as its card counts it', (example) => {
    expect(summaryText(exampleHolds(example))).toBe(cards.find((card) => card.id === example.id)?.meta)
  })

  it.each(examples())('builds for $id the document that the app opens, new each time', (example) => {
    const doc = exampleDocument(example)
    // A document's own id is drawn anew at each build: everything else is the same.
    expect({ ...doc, id: '' }).toEqual({ ...loadSample(example.id), id: '' })
    expect(doc.id).not.toBe(exampleDocument(example).id)
  })

  it('builds nothing for a row that is not of the list', () => {
    const [first] = examples()
    for (const id of ['tiny', '../tiny', '']) expect(() => exampleDocument({ ...first, id })).toThrow('is not an example of the list')
  })

  it('loads nothing of the command line, the server, a store or the page', () => {
    const { files } = loadedWith('src/samples/list.ts')
    expect(files).toContain('src/samples/index.ts')
    expect(files.filter((file) => /^(cli|server|mcp)\/|^src\/(store|ui|scene|commands|remote|persistence)\/|\.tsx$/.test(file))).toEqual([])
  })
})
