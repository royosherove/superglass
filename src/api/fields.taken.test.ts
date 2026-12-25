import { describe, expect, it, vi } from 'vitest'
import { Fields } from './fields'

/**
 * `Fields.taken`: a field read by a reader of the caller's. What the reader makes nothing of is refused by the
 * caller's whole sentence, which shows nothing of what was sent.
 */

class Refused extends Error {}

const fail = (message: string): never => {
  throw new Refused(message)
}

const SENTENCE = '"tint" takes one of "warm", "cool".'
const tint = (sent: unknown): 'warm' | 'cool' | undefined => (sent === 'warm' || sent === 'cool' ? sent : undefined)

/** A text of a stranger: a terminal escape and a line break, each by its number, and a mark that no refusal may hold. */
const MARK = 'QX-MARK-19'
const HOSTILE = `${String.fromCharCode(27)}[2J${MARK}${String.fromCharCode(10)}${MARK}`

describe('Fields.taken', () => {
  it('answers what the reader makes of the field', () => {
    expect(new Fields({ tint: 'cool' }, fail).taken('tint', tint, SENTENCE)).toBe('cool')
  })

  it.each([[{}], [{ tint: undefined }], [{ tint: null }]])('answers nothing where the field is absent or null (%j), and the reader is not asked', (raw) => {
    const reader = vi.fn(tint)
    expect(new Fields(raw, fail).taken('tint', reader, SENTENCE)).toBeUndefined()
    expect(reader).not.toHaveBeenCalled()
  })

  it.each([[HOSTILE], [7], [['warm']], [{ warm: true }], [true], [MARK.repeat(10_000)], ['__proto__'], ['constructor']])('refuses what the reader makes nothing of by the sentence of the caller, to the letter', (sent) => {
    let message = 'not refused'
    try {
      new Fields({ tint: sent }, fail, 'style.').taken('tint', tint, SENTENCE)
    } catch (error) {
      if (!(error instanceof Refused)) throw error
      message = error.message
    }
    expect(message).toBe(SENTENCE)
    expect(message).not.toContain(MARK)
  })

  it('marks the field as read: finish refuses a field beside it and not the field itself', () => {
    const fields = new Fields({ tint: 'warm' }, fail)
    fields.taken('tint', tint, SENTENCE)
    expect(() => fields.finish()).not.toThrow()
    const two = new Fields({ tint: 'warm', shade: 1 }, fail)
    two.taken('tint', tint, SENTENCE)
    expect(() => two.finish()).toThrow('unknown field "shade"')
  })
})
