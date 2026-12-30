import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { applyOps } from './ops'

/** One refusal of a batch names every concept that the batch sends for a shape and the catalogue does not hold. */

const box = (concept: string): object => ({ op: 'addShape', concept, label: 'Oven' })

function refusal(ops: readonly unknown[]): string {
  try {
    applyOps(createDocument('Bakery'), ops)
  } catch (error) {
    return (error as Error).message
  }
  return ''
}

const SEARCH = 'Search the concepts with the catalogue command ("superglass catalogue --search …"), the get_catalogue tool or GET /api/catalogue.'
const NO_FIT = 'No concept fits? Leave "concept" out and send "kind": "roundedBox" with your label.'

describe('the concepts of a batch that the catalogue does not hold', () => {
  it('are named in one refusal, each with its place and what fits it', () => {
    expect(refusal([box('database'), box('error'), box('queue'), box('quota'), box('note'), box('sourdough-starter'), box('x-bakery.oven')])).toBe(
      `ops[1] (addShape): "concept" "error" is not in the catalogue. Did you mean "alarm" or "production-issue"? ${SEARCH} ` +
        'Also not in the catalogue: "quota" (ops[3]): "threshold" or "rate"; "note" (ops[4]): a kind, send "kind": "note"; ' +
        `"sourdough-starter" (ops[5]): nothing near; "x-bakery.oven" (ops[6]): no shape of a pack has this id here. ${NO_FIT}`,
    )
  })

  it('one alone is refused with how to draw a shape without a concept', () => {
    expect(refusal([box('sourdough-starter')])).toBe(`ops[0] (addShape): "concept" "sourdough-starter" is not in the catalogue. ${SEARCH} ${NO_FIT}`)
  })

  it('a text that is sent twice is named once, and one that differs only in its case is the same text', () => {
    const said = refusal([box('quota'), box('QUOTA'), box('timeout'), box('timeout')])
    expect(said).toContain('Also not in the catalogue: "timeout" (ops[2]): "wait" or "threshold".')
    expect(said).not.toContain('QUOTA')
  })

  it.each([
    [10, false],
    [11, true],
    [400, true],
  ])('%i of them: ten are named, and that there are more is said: %s', (count, more) => {
    const said = refusal(Array.from({ length: count }, (_, index) => box(`zzzz-${index}-zzzz`)))
    expect(said.match(/nothing near/g)).toHaveLength(9)
    expect(said.includes('; and more after these.')).toBe(more)
  })

  it('a kind that is sent as a concept is told to be one, with no word of the catalogue where nothing else is unknown', () => {
    expect(refusal([box('note'), box('zone')])).toBe('ops[0] (addShape): "note" is a kind, not a concept: send "kind": "note" and leave "concept" out. Also not in the catalogue: "zone" (ops[1]): a kind, send "kind": "zone".')
  })

  it('a kind before a text that nothing fits: the search is named once', () => {
    const said = refusal([box('note'), box('sourdough-starter')])
    expect(said.split(SEARCH)).toHaveLength(2)
    expect(said.endsWith(NO_FIT)).toBe(true)
  })

  it('a change of a shape and a change of many are read too, and a filter is not', () => {
    const said = refusal([
      { op: 'addShape', id: 'n1', label: 'Oven' },
      { op: 'updateShape', shape: 'n1', concept: 'timeout' },
      { op: 'updateWhere', shapes: { concept: 'quota' }, set: { concept: 'dlq' } },
    ])
    expect(said).toContain('ops[1] (updateShape): "concept" "timeout" is not in the catalogue. Did you mean "wait" or "threshold"?')
    expect(said).toContain('Also not in the catalogue: "dlq" (ops[2]): "queue".')
    expect(said).not.toContain('quota')
    expect(said).not.toContain(NO_FIT)
  })

  it('another fault is refused as it is, with no word of the concepts after it', () => {
    expect(refusal([{ op: 'addShape', kind: 'octagon' }, box('error')])).not.toContain('catalogue')
  })

  it('no guess is placed: nothing of the batch is drawn', () => {
    const doc = createDocument('Bakery')
    expect(() => applyOps(doc, [box('database'), box('error')])).toThrow('"error"')
    expect(Object.keys(doc.nodes)).toEqual([])
  })
})
