import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { DocumentError, DOCUMENT_FORMAT, DOCUMENT_VERSION, LIMITS, parseDocument, RUN_FORMAT, serializeDocument } from '../model/validate'
import { isNoDiagram } from './noDiagram'
import { tell, TELL_BYTES } from './tell'

/** A diagram as it is saved: its mark stands first. */
const saved = serializeDocument(createDocument('Checkout'))

/** The same diagram written by another tool: its mark stands last, past the bytes the teller looks at. */
function markLast(): string {
  const { format, ...rest } = JSON.parse(saved) as Record<string, unknown>
  return JSON.stringify({ padding: ' '.repeat(TELL_BYTES), ...rest, format })
}

/** A diagram of one shape more than the reader opens, its mark last. */
function tooManyShapes(): string {
  const { format, ...rest } = JSON.parse(saved) as Record<string, unknown>
  const nodes = Object.fromEntries(Array.from({ length: LIMITS.nodes + 1 }, (_, at) => [`n_${at}`, { id: `n_${at}` }]))
  return JSON.stringify({ ...rest, nodes, format })
}

/** The kind of the reader's refusal of a text; undefined where it reads it. */
function refusalOf(text: string): string | undefined {
  try {
    parseDocument(text)
    return undefined
  } catch (error) {
    return error instanceof DocumentError ? error.kind : 'no refusal of the reader'
  }
}

describe('whether the whole text of a file is no diagram at all', () => {
  it.each([
    ['a package file', '{\n  "name": "shop",\n  "version": "1.0.0",\n  "scripts": { "build": "vite build" }\n}'],
    ['a list', '[1, 2, 3]'],
    ['a number', '42'],
    ['nothing', 'null'],
    ['a recorded run, which is asked before this question', JSON.stringify({ format: RUN_FORMAT, version: 1 })],
    ['JSON lines', '{"at": 1}\n{"at": 2}\n'],
    ['plain words', 'Notes of the day'],
    ['white space alone', ' \n\t\n'],
  ])('%s is none: it is kept as a file', (_what, text) => {
    expect(isNoDiagram(text)).toBe(true)
  })

  it('a saved diagram is one, wherever its mark stands', () => {
    expect(isNoDiagram(saved)).toBe(false)
    expect(isNoDiagram(markLast())).toBe(false)
  })

  it('a diagram whose mark stands past its first bytes is told nothing by them and by its name, and is one by its text: it still opens', () => {
    const text = new TextEncoder().encode(markLast())
    expect(tell(text, text.length, 'checkout.json')).toBe('unknown')
    expect(isNoDiagram(markLast())).toBe(false)
  })

  it.each([
    ['is cut short', saved.slice(0, saved.length / 2)],
    ['was written by a newer version', JSON.stringify({ format: DOCUMENT_FORMAT, version: DOCUMENT_VERSION + 1 })],
  ])('a diagram that %s is not none: the opener has it, and says why', (_what, text) => {
    expect(isNoDiagram(text)).toBe(false)
  })

  it('a diagram that the reader refuses as too large is not none either', () => {
    const text = tooManyShapes()
    expect(refusalOf(text)).toBe('too-large')
    expect(isNoDiagram(text)).toBe(false)
  })
})
