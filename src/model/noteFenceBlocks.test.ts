import { describe, expect, it } from 'vitest'
import { AS_EXPLANATION, AS_NOTE, readExplanation, readHeld, tooLong } from './explanationRead'

/** A block of code as the reader of blocks takes it from a file, an operation or a store. Every line of code here is a made-up tally of crates. */

const of = (...codes: number[]): string => String.fromCharCode(...codes)
const NO_TEXT = 'Block 1 has no "text": a block of code is { "block": "code", "text": "its lines" }. It was left out.'
const NO_WORDS = 'Block 1 has no words: it was left out.'
const NOT_KNOWN = 'Block 1 is of a kind this app does not know: it was left out.'
const UNSEEN_READ = 'A line break or a mark that is not seen was read as a space.'
const asNote = (blocks: unknown) => readExplanation(blocks, AS_NOTE)

describe('a block of code, read as a note', () => {
  it('is its text to the letter, a fresh block of two keys in the order of a file', () => {
    const came = { text: 'plums  4\n\tfigs 3  \n\n x', block: 'code' }
    const { blocks, notes, unknown } = asNote([came])
    expect({ blocks, notes, unknown }).toEqual({ blocks: [{ block: 'code', text: came.text }], notes: [], unknown: [] })
    expect(blocks[0]).not.toBe(came)
    expect(Object.keys(blocks[0])).toEqual(['block', 'text'])
  })

  it.each([
    ['a number', 7],
    ['a list', ['plums 4']],
    ['an object', { text: 'plums 4' }],
    ['true', true],
  ])('is left out and said where its text is %s', (_what, text) => {
    expect(asNote([{ block: 'code', text }])).toEqual({ blocks: [], notes: [NO_TEXT], unknown: [] })
  })

  it('is left out and said where it has no text, or null for one', () => {
    expect(asNote([{ block: 'code' }]).notes).toEqual([NO_TEXT])
    expect(asNote([{ block: 'code', text: null }]).notes).toEqual([NO_TEXT])
  })

  it('is left out and said as a block with no words where its text is blanks alone', () => {
    expect(asNote([{ block: 'code', text: ' \n\t \n' }])).toEqual({ blocks: [], notes: [NO_WORDS], unknown: [] })
    expect(asNote([{ block: 'code', text: '' }])).toEqual({ blocks: [], notes: [NO_WORDS], unknown: [] })
  })

  it.each(['runs', 'link', 'level', 'strong', 'items'])('says a key %s beside its text as one it does not know, and keeps the text alone', (key) => {
    expect(asNote([{ block: 'code', text: 'plums 4', [key]: [{ text: 'figs', strong: true, link: 'https://crates.example/' }] }])).toEqual({
      blocks: [{ block: 'code', text: 'plums 4' }],
      notes: [],
      unknown: [{ on: 'a block of a note', key }],
    })
  })

  it('reads neither its kind nor its text through a prototype', () => {
    expect(asNote([Object.create({ block: 'code', text: 'plums 4' })])).toEqual({ blocks: [], notes: [NOT_KNOWN], unknown: [] })
    expect(asNote([Object.assign(Object.create({ text: 'plums 4' }), { block: 'code' })])).toEqual({ blocks: [], notes: [NO_TEXT], unknown: [] })
  })

  it('ends its lines with line feeds', () => {
    expect(asNote([{ block: 'code', text: 'plums 4\r\n  figs 3\rdates' }])).toEqual({ blocks: [{ block: 'code', text: 'plums 4\n  figs 3\ndates' }], notes: [], unknown: [] })
  })

  it('holds one blank for each sign that is not seen, so that columns stay, and says so once', () => {
    const unseen = [0x00, 0x1b, 0x7f, 0x200b, 0x200e, 0x202e, 0x2028, 0x2066, 0xfeff]
    const text = unseen.map((sign) => `a${of(sign)}${of(sign)}b`).join('\n')
    expect(asNote([{ block: 'code', text }, { block: 'code', text: `c${of(0x202e)}d` }])).toEqual({
      blocks: [
        { block: 'code', text: unseen.map(() => 'a  b').join('\n') },
        { block: 'code', text: 'c d' },
      ],
      notes: [UNSEEN_READ],
      unknown: [],
    })
  })

  it('lets go of the marks of the tag block', () => {
    const tag = String.fromCodePoint(0xe0041, 0xe007f)
    expect(asNote([{ block: 'code', text: `plums${tag} 4` }]).blocks).toEqual([{ block: 'code', text: 'plums 4' }])
  })

  it('counts against the words of the note and is cut at the bound with the one sentence; what follows is left out', () => {
    const read = asNote([{ block: 'text', runs: 'ab' }, { block: 'code', text: 'x '.repeat(5_000) }, { block: 'text', runs: 'after' }])
    expect(read.blocks).toEqual([{ block: 'text', runs: [{ text: 'ab' }] }, { block: 'code', text: 'x '.repeat(4_999) }])
    expect(read.notes).toEqual([tooLong(AS_NOTE)])
  })

  it('is cut before the first half of a letter of two halves at the bound', () => {
    const read = asNote([{ block: 'code', text: `${'x'.repeat(9_999)}${of(0xd83d, 0xde00)}` }])
    expect(read.blocks).toEqual([{ block: 'code', text: 'x'.repeat(9_999) }])
    expect(read.notes).toEqual([tooLong(AS_NOTE)])
  })

  it('is read again as itself from what the app holds', () => {
    const blocks = [{ block: 'code', text: 'plums  4\n\tfigs 3' }]
    expect(readHeld(blocks, AS_NOTE)).toEqual({ blocks, notes: [], unknown: [] })
    expect(readHeld(readHeld(blocks, AS_NOTE).blocks, AS_NOTE).blocks).toEqual(blocks)
  })
})

describe('a block of code, read as an explanation', () => {
  it('is of a kind this app does not know: left out, with the sentence of every such kind', () => {
    expect(readExplanation([{ block: 'code', text: 'plums 4' }])).toEqual({ blocks: [], notes: [NOT_KNOWN], unknown: [] })
    expect(readExplanation([{ block: 'code', text: 'plums 4' }], AS_EXPLANATION)).toEqual({ blocks: [], notes: [NOT_KNOWN], unknown: [] })
    expect(readHeld([{ block: 'code', text: 'plums 4' }]).blocks).toEqual([])
  })
})
