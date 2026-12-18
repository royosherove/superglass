import { describe, expect, it } from 'vitest'
import { ACCOUNT_ID_MAX_LENGTH, accountIdOf } from '../model/accountId'
import { createDocument } from '../model/defaults'
import { parseDocument, serializeDocument } from '../model/validate'
import { at, expectSound, full } from './testing/documents'

const SHAPE = 'n_a'
const made = (...codes: number[]): string => String.fromCodePoint(...codes)

/** The fixture with the account id of one shape written as `value`; left out for undefined. */
function withId(value: unknown): ReturnType<typeof full> {
  const doc = full()
  if (value === undefined) delete at(doc, 'nodes', SHAPE).accountId
  else at(doc, 'nodes', SHAPE).accountId = value
  return doc
}
const read = (value: unknown) => {
  const { doc, warnings } = expectSound(withId(value))
  return { id: doc.nodes[SHAPE].accountId, said: warnings.filter((warning) => warning.includes('accountId"')) }
}
const written = (value: unknown) => at(JSON.parse(serializeDocument(parseDocument(withId(value)).doc)), 'nodes', SHAPE)

describe('a drawing with no account id, in a file', () => {
  it('is written to the byte as it was: no key, no word', () => {
    const doc = createDocument('Plain')
    const before = serializeDocument(doc)
    expect(before).not.toContain('accountId')
    const again = parseDocument(JSON.parse(before))
    expect(again.warnings).toEqual([])
    expect(serializeDocument(again.doc)).toBe(before)
  })

  it('nothing written stays nothing: the shape keeps no id, nothing is said, and the file gets no key', () => {
    for (const none of [undefined, null]) {
      expect(read(none)).toEqual({ id: undefined, said: [] })
      expect('accountId' in parseDocument(withId(none)).doc.nodes[SHAPE]).toBe(false)
      expect('accountId' in written(none)).toBe(false)
    }
  })
})

describe('the account id of a shape, in a file', () => {
  it('is kept as it is written, and written again after the state', () => {
    for (const id of ['123456789012', '001234', 'my-project-42', 'x'.repeat(ACCOUNT_ID_MAX_LENGTH)]) expect(read(id)).toEqual({ id, said: [] })
    const keys = Object.keys(written('123456789012'))
    expect(written('123456789012').accountId).toBe('123456789012')
    expect(keys.indexOf('accountId')).toBe(keys.indexOf('state') + 1)
  })

  it('is kept on a shape that is no account zone: the file asks no concept', () => {
    const doc = full()
    const kept = expectSound(doc).doc
    const others = Object.values(kept.nodes).filter((node) => node.concept !== 'cloud-account' && node.concept !== 'aws-account')
    expect(others.length).toBeGreaterThan(0)
    for (const node of others) expect(node.accountId).toBe(at(doc, 'nodes', node.id).accountId)
  })

  it('is read as an operation reads it: a separator of lines or of paragraphs beside a line break or a tab is one blank', () => {
    const [line, paragraph] = [made(0x2028), made(0x2029)]
    expect(read(`x${line}"${line}${made(0x0a)}y`).id).toBe('x " y')
    expect(read(`12${made(0x09)}${paragraph}34`).id).toBe('12 34')
    expect(read(`12${paragraph}${made(0x0d, 0x0a)}${line}34`).id).toBe('12 34')
    for (const sent of [`12${line}${line}34`, `12${made(0x09)}${made(0x0a)}34`, `${line}12${made(0x0a)}`]) expect(read(sent).id).toBe(accountIdOf(sent))
  })

  it('comes back the same from a file written twice', () => {
    const once = serializeDocument(parseDocument(withId('001234')).doc)
    expect(serializeDocument(parseDocument(JSON.parse(once)).doc)).toBe(once)
  })

  it('a longer text is cut to 40 characters, and said: a megabyte too', () => {
    const { id, said } = read('7'.repeat(41))
    expect(id).toBe('7'.repeat(40))
    expect(said).toEqual([expect.stringContaining('was too long, shortened to 40 characters')])
    expect(read('8'.repeat(1_000_000)).id).toBe('8'.repeat(40))
  })

  it('a number is read as its digits, and said', () => {
    const { id, said } = read(123456789012)
    expect(id).toBe('123456789012')
    expect(said).toEqual([expect.stringContaining('was 123456789012, read as text')])
  })

  it.each([
    ['a list', ['1'], 'not text'],
    ['an object', { id: '1' }, 'not text'],
    ['an empty text', '', 'was empty'],
    ['a text of blanks', '   ', 'was empty'],
    ['a mark of direction alone', made(0x202e), 'was empty'],
    ['a no-width space alone', made(0x200b), 'was empty'],
  ])('%s is left out, and said', (_what, value, note) => {
    const { id, said } = read(value)
    expect(id).toBeUndefined()
    expect(said).toEqual([expect.stringContaining(note)])
    expect('accountId' in written(value)).toBe(false)
  })

  it('a line break or a tab becomes one blank, a control character and a mark of direction go, and each is said', () => {
    const removed = 'contained control characters, which were removed'
    expect(read(`1234${made(0x0d, 0x0a)}5678`)).toEqual({ id: '1234 5678', said: [expect.stringContaining(removed)] })
    expect(read(`1234${made(0x09)}5678`)).toEqual({ id: '1234 5678', said: [expect.stringContaining(removed)] })
    expect(read(`${made(0x1b)}[31m1234${made(0x07)}`)).toEqual({ id: '[31m1234', said: [expect.stringContaining(removed)] })
    expect(read(`12${made(0x202e)}34`)).toEqual({ id: '1234', said: [expect.stringContaining(removed)] })
  })

  it('the space around an id is taken off before it is measured, and nothing is said', () => {
    const id = '4'.repeat(ACCOUNT_ID_MAX_LENGTH)
    expect(read(`   ${id}   `)).toEqual({ id, said: [] })
  })

  it('half of a pair is kept as it stands, and a cut leaves no half of a pair', () => {
    const endsInAHalf = `${'x'.repeat(ACCOUNT_ID_MAX_LENGTH - 1)}${made(0xd83d)}`
    expect(read(endsInAHalf)).toEqual({ id: endsInAHalf, said: [] })
    expect(written(endsInAHalf).accountId).toBe(endsInAHalf)
    const cutInAPair = read(`${'x'.repeat(ACCOUNT_ID_MAX_LENGTH - 1)}${made(0x1f600)}`)
    expect(cutInAPair.id).toBe('x'.repeat(ACCOUNT_ID_MAX_LENGTH - 1))
    expect(cutInAPair.said).toEqual([expect.stringContaining('was too long, shortened to 39 characters')])
  })

  it('a long text whose first characters show nothing is left out, and the sentence says that it was too long', () => {
    const { id, said } = read(`${made(0x200b).repeat(ACCOUNT_ID_MAX_LENGTH)}x`)
    expect(id).toBeUndefined()
    expect(said).toEqual([expect.stringContaining('was too long, and its first 40 characters show nothing')])
  })
})
