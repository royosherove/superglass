import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { describeChanges } from './diff'
import { OpError } from './fields'
import { applyOps } from './ops'
import { describeDocument } from './outline'

const TEXT = '#aabbcc'
const PLATE = '#113355'
const FIELDS = ['textColor', 'textBackground'] as const

/** Five shapes in a row and the connectors `ab`, `bc`, `cd` and `de` between them. */
function drawing(): ArchDocument {
  const doc = createDocument('Drawing')
  const layerId = doc.layers[0].id
  const ids = ['a', 'b', 'c', 'd', 'e']
  ids.forEach((id, at) => (doc.nodes[id] = createNode({ id, kind: 'box', x: at * 400, z: 0, layerId })))
  for (let at = 1; at < ids.length; at++) doc.edges[ids[at - 1] + ids[at]] = createEdge({ id: ids[at - 1] + ids[at], source: ids[at - 1], target: ids[at], label: 'asks' })
  return doc
}

const after = (doc: ArchDocument, ...ops: unknown[]): ArchDocument => applyOps(doc, ops).doc
const styleOf = (doc: ArchDocument, id: string): Record<string, unknown> => ({ ...doc.edges[id].style })
/** The line of a connector in the outline, from its arrow on. */
const lineOf = (doc: ArchDocument, id: string): string => describeDocument(doc).split('\n').find((line) => line.includes(`(${id} `))?.trim() ?? ''

/** Each operation that reads the style of a connector, with the name by which a refusal says a field of that style. */
const OPERATIONS = [
  { op: 'connect', named: 'style', with: (style: object) => ({ op: 'connect', from: 'a', to: 'c', id: 'ac', style }) },
  { op: 'updateConnector', named: 'style', with: (style: object) => ({ op: 'updateConnector', connector: 'ab', style }) },
  { op: 'updateWhere', named: 'set.style', with: (style: object) => ({ op: 'updateWhere', connectors: {}, set: { style } }) },
]

describe('style.textColor and style.textBackground of a connector: a colour as # and three or six hex digits', () => {
  it('connect lays both, trimmed and in small letters, and lays neither where it is left out or null', () => {
    const made = after(drawing(), { op: 'connect', from: 'a', to: 'c', id: 'ac', style: { textColor: ' #AABBCC ', textBackground: '#1A5' } })
    expect(styleOf(made, 'ac')).toMatchObject({ textColor: TEXT, textBackground: '#1a5' })
    for (const style of [{}, { textColor: null, textBackground: null }]) {
      const plain = styleOf(after(drawing(), { op: 'connect', from: 'a', to: 'c', id: 'ac', style }), 'ac')
      expect(FIELDS.filter((field) => field in plain)).toEqual([])
    }
  })

  it('updateConnector sets one and leaves the other as it stood, and null takes one away and leaves the other', () => {
    const both = after(drawing(), { op: 'updateConnector', connector: 'ab', style: { textColor: TEXT } }, { op: 'updateConnector', connector: 'ab', style: { textBackground: PLATE } })
    expect(styleOf(both, 'ab')).toMatchObject({ textColor: TEXT, textBackground: PLATE })
    expect(FIELDS.filter((field) => field in styleOf(both, 'bc'))).toEqual([])
    const one = styleOf(after(both, { op: 'updateConnector', connector: 'ab', style: { textColor: null } }), 'ab')
    expect(['textColor' in one, one.textBackground]).toEqual([false, PLATE])
    expect(styleOf(after(both, { op: 'updateConnector', connector: 'ab', style: { width: 3 } }), 'ab')).toMatchObject({ textColor: TEXT, textBackground: PLATE })
  })

  it('updateWhere sets both on every connector that matches, and null takes both away from every one', () => {
    const before = drawing()
    const set = after(before, { op: 'updateWhere', connectors: {}, set: { style: { textColor: TEXT, textBackground: PLATE } } })
    expect(Object.keys(set.edges).map((id) => [styleOf(set, id).textColor, styleOf(set, id).textBackground])).toEqual(Array(4).fill([TEXT, PLATE]))
    const back = after(set, { op: 'updateWhere', connectors: {}, set: { style: { textColor: null, textBackground: null } } })
    expect(Object.keys(back.edges).flatMap((id) => FIELDS.filter((field) => field in styleOf(back, id)))).toEqual([])
    expect(back.edges).toEqual(before.edges)
  })
})

describe('a value that is no such colour', () => {
  const text = (...points: number[]): string => String.fromCodePoint(...points)
  const HASH = 35
  const A = 97
  /** Each made from its code points, or a value that is no text. */
  const NO_COLOURS: Array<[what: string, value: unknown]> = [
    ['the name of a colour', text(114, 101, 100)],
    ['the word auto', text(97, 117, 116, 111)],
    ['the word none', text(110, 111, 110, 101)],
    ['the word transparent', text(116, 114, 97, 110, 115, 112, 97, 114, 101, 110, 116)],
    ['a text that begins as the address of a picture', text(117, 114, 108, 40, 120, 41)],
    ['a colour, a semicolon and a second declaration', text(HASH, A, 98, 99, 59, 99, 111, 108, 111, 114, 58, 114, 101, 100)],
    ['a colour after the escape character', text(27, HASH, A, 98, 99)],
    ['a colour after a mark that turns the direction of writing', text(0x202e, HASH, A, 98, 99)],
    ...[4, 5, 7, 8].map((digits): [string, unknown] => [`a hash and ${digits} digits`, text(HASH, ...Array<number>(digits).fill(A))]),
    ['a hash and full width digits', text(HASH, 0xff11, 0xff12, 0xff13)],
    ['a hash and a million hex letters', text(HASH) + text(A).repeat(1_000_000)],
    ['an empty text', text()],
    ['a number', 0xaabbcc],
    ['true', true],
    ['a list', [text(HASH, A, 98, 99)]],
    ['an object', { colour: text(HASH, A, 98, 99) }],
  ]
  const sentence = (field: string): string => `"${field}" must be a colour written as # and three or six hex digits, like "#3d6dff", or null for the usual colour.`

  describe.each(OPERATIONS)('in $op', (operation) => {
    it.each(FIELDS)('style.%s is refused in one sentence that says what to send and nothing of what was sent', (field) => {
      for (const [what, value] of NO_COLOURS) {
        const doc = drawing()
        const before = structuredClone(doc)
        let said = ''
        try {
          // A batch whose first operation would stand: the whole of it is refused.
          applyOps(doc, [{ op: 'updateConnector', connector: 'bc', style: { textColor: TEXT } }, operation.with({ [field]: value })])
        } catch (error) {
          expect(error, what).toBeInstanceOf(OpError)
          said = (error as OpError).message
        }
        expect(said, what).toBe(`ops[1] (${operation.op}): ${sentence(`${operation.named}.${field}`)}`)
        expect(doc, what).toEqual(before)
      }
    })
  })
})

describe('what is read back of the colours of the text of a connector', () => {
  const both = (): ArchDocument => after(drawing(), { op: 'updateConnector', connector: 'ab', style: { textColor: TEXT, textBackground: PLATE, fontSize: 21 } })

  it('the outline says each after the text size, where the connector says it', () => {
    expect(lineOf(both(), 'ab')).toBe(`-> b "Box" (ab "asks", text size 21, text colour ${TEXT}, text background ${PLATE})`)
    expect(lineOf(after(drawing(), { op: 'updateConnector', connector: 'ab', style: { textBackground: PLATE } }), 'ab')).toBe(`-> b "Box" (ab "asks", text background ${PLATE})`)
    expect(lineOf(drawing(), 'ab')).toBe('-> b "Box" (ab "asks")')
  })

  it('the list of changes says a colour that was set, one that changed and one that went back to the usual colour', () => {
    const changes = (before: ArchDocument, style: object): string[] => describeChanges(before, after(before, { op: 'updateConnector', connector: 'ab', style }))
    expect(changes(drawing(), { textColor: TEXT, textBackground: PLATE })).toEqual([`changed the text colour of connector ab to ${TEXT}`, `changed the text background of connector ab to ${PLATE}`])
    expect(changes(both(), { textColor: '#000' })).toEqual(['changed the text colour of connector ab to #000'])
    expect(changes(both(), { textColor: null, textBackground: null })).toEqual(['changed the text colour of connector ab back to the usual colour', 'changed the text background of connector ab back to the usual colour'])
  })

  it('the list of changes counts the connectors where more than three change alike', () => {
    const before = drawing()
    const set = after(before, { op: 'updateWhere', connectors: {}, set: { style: { textBackground: PLATE } } })
    expect(describeChanges(before, set)).toEqual([`changed the text background of 4 connectors to ${PLATE}`])
    expect(describeChanges(set, after(set, { op: 'updateWhere', connectors: {}, set: { style: { textBackground: null } } }))).toEqual(['changed the text background of 4 connectors back to the usual colour'])
  })

  it('a text size that is taken away is said by the word of the operation, none', () => {
    const sized = after(drawing(), { op: 'updateConnector', connector: 'ab', style: { fontSize: 21 } })
    expect(describeChanges(sized, after(sized, { op: 'updateConnector', connector: 'ab', style: { fontSize: null } }))).toEqual(['changed the text size of connector ab to none'])
  })
})
