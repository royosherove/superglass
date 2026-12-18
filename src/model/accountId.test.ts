import { describe, expect, it } from 'vitest'
import { ACCOUNT_ID_MAX_LENGTH, accountIdLine, accountIdOf, accountIdShown, accountZoneConcepts, isAccountId, isAccountZone } from './accountId'
import { createNode } from './defaults'
import type { NodeItem } from './types'

const made = (...codes: number[]): string => String.fromCodePoint(...codes)

describe('an account zone', () => {
  it('is a shape whose concept is the account zone, or runs as it', () => {
    expect(isAccountZone({ concept: 'cloud-account' })).toBe(true)
    expect(isAccountZone({ concept: 'aws-account' })).toBe(true)
    expect(isAccountZone(createNode({ concept: 'aws-account', layerId: 'l1' }))).toBe(true)
  })

  it.each([undefined, '', 'boundary', 'sandbox', 'service', 'aws-organizations', 'no-such-concept', '__proto__', 'constructor'])('is no shape of the concept %s', (concept) => {
    expect(isAccountZone({ concept })).toBe(false)
  })

  it('is made by the shipped concepts that the model names, the plain one first', () => {
    const concepts = accountZoneConcepts()
    expect(concepts[0]).toBe('cloud-account')
    expect(concepts).toContain('aws-account')
    for (const concept of concepts) expect(isAccountZone({ concept })).toBe(true)
  })
})

describe('the account id of an account zone', () => {
  it('is any text on one line: 12 digits, digits that begin with 0, a name, an id with hyphens', () => {
    for (const id of ['123456789012', '001234', 'my-project-42', '9f1c2d3e-0000-4a5b-8c6d-7e8f9a0b1c2d', 'x'.repeat(ACCOUNT_ID_MAX_LENGTH)]) {
      expect(accountIdOf(id)).toBe(id)
      expect(isAccountId(id)).toBe(true)
    }
  })

  it('is kept on one line with no space around it, however long: a break becomes a blank, a control and a mark of direction go', () => {
    expect(accountIdOf('  123456789012 ')).toBe('123456789012')
    expect(accountIdOf(`1234${made(0x0d, 0x0a)}5678`)).toBe('1234 5678')
    expect(accountIdOf(`1234${made(0x09)}5678`)).toBe('1234 5678')
    expect(accountIdOf(`1234${made(0x2028)}5678`)).toBe('1234 5678')
    expect(accountIdOf(`${made(0x1b)}[31m1234${made(0x07)}`)).toBe('[31m1234')
    expect(accountIdOf(`12${made(0x202e)}34${made(0x200f)}`)).toBe('1234')
    expect(accountIdOf('x'.repeat(100))).toBe('x'.repeat(100))
  })

  it.each([
    ['an empty text', []],
    ['blanks', [0x20, 0x20]],
    ['a line break and a tab', [0x0a, 0x09]],
    ['a no-width space', [0x200b]],
    ['a byte-order mark', [0xfeff]],
    ['a mark of direction', [0x202e]],
    ['a tag', [0xe0061]],
    ['several of them with blanks between', [0x200b, 0x20, 0x2060, 0x00a0, 0x200d]],
  ])('a text that shows nothing is no id: %s', (_what, codes) => {
    expect(accountIdOf(made(...codes))).toBeUndefined()
    expect(isAccountId(made(...codes))).toBe(false)
  })

  it('is 40 characters at the most, and nothing but a text that is kept as it is written', () => {
    expect(ACCOUNT_ID_MAX_LENGTH).toBe(40)
    expect(isAccountId('x'.repeat(41))).toBe(false)
    for (const other of [123456789012, null, undefined, true, ['1'], { id: '1' }, ' 1', '1 ', `1${made(0x0a)}2`, `1${made(0x202e)}2`]) expect(isAccountId(other)).toBe(false)
  })

  it('is kept the same when it is kept a second time', () => {
    const UNITS = [0x31, 0x32, 0x20, 0x09, 0x0a, 0x0d, 0x00, 0x1b, 0x7f, 0x85, 0xad, 0x200b, 0x200d, 0x200e, 0x202e, 0x2028, 0x2060, 0xfeff, 0xd83d, 0xde00, 0xdb40, 0xdc41, 0xdc7f, 0x3c]
    let state = 7
    const next = (below: number): number => {
      state = (Math.imul(state, 1103515245) + 12345) >>> 0
      return (state >>> 8) % below
    }
    for (let round = 0; round < 2_000; round++) {
      const written = String.fromCharCode(...Array.from({ length: next(41) }, () => UNITS[next(UNITS.length)]))
      const kept = accountIdOf(written)
      if (kept !== undefined) expect(accountIdOf(kept)).toBe(kept)
    }
  })
})

/** An account zone of AWS named "Payments", `width` wide, its title written at `fontSize`, with the id `accountId` where one is given. */
function zone(accountId?: string, width = 480, fontSize = 14): NodeItem {
  const shape = createNode({ id: 'z', layerId: 'l', concept: 'aws-account', label: 'Payments' })
  return { ...shape, ...(accountId !== undefined && { accountId }), size: { ...shape.size, width }, style: { ...shape.style, fontSize } }
}

describe('the id of an account zone as it is shown', () => {
  it('is the id of a zone of either account concept, and nothing where the zone has none', () => {
    expect(accountIdShown(zone('123456789012'))).toBe('123456789012')
    expect(accountIdShown({ concept: 'cloud-account', accountId: 'my-project-42' })).toBe('my-project-42')
    expect(accountIdShown(zone())).toBeUndefined()
  })

  it('is nothing on a shape that is no account zone, though the shape keeps an id', () => {
    for (const concept of ['service', 'linked-diagram', undefined]) expect(accountIdShown({ concept, accountId: 'acct-prod-0042' })).toBeUndefined()
  })

  it('is read anew: one line of 40 characters at the most, with no control, no mark of direction and no half of a pair', () => {
    expect(accountIdShown(zone(`12${made(0x0a)}34${made(0x202e)}56${made(0x1b)}[31m`))).toBe('12 3456[31m')
    expect(accountIdShown(zone('x'.repeat(4_000)))).toBe('x'.repeat(ACCOUNT_ID_MAX_LENGTH))
    expect(accountIdShown(zone(`1234${made(0xd83d)}`))).toBe('1234')
    expect(accountIdShown(zone(made(0x202e, 0x0a, 0x09)))).toBeUndefined()
  })
})

describe('the line that an account zone says under its name', () => {
  const lettersOf = (line: string | undefined): number => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(line ?? '')].length

  it('is the id whole where the row of the title holds its letters, each as wide as it is drawn at the most', () => {
    // 480 wide with 12 at each side leaves 456, which is 32.57 sizes of a letter of 14: forty letters of ASCII take 32.4.
    expect(accountIdLine(zone('123456789012'))).toBe('123456789012')
    expect(accountIdLine(zone('W'.repeat(40)))).toBe('W'.repeat(40))
    // Twelve digits take 7.44 sizes of a letter: at 14 they are whole from 129 wide.
    expect(accountIdLine(zone('123456789012', 129))).toBe('123456789012')
    expect(accountIdLine(zone('0a1b2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d', 440, 15))).toBe('0a1b2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d')
  })

  it('is cut to the first letters that the row holds beside a "…"', () => {
    expect(accountIdLine(zone('a'.repeat(40), 300))).toBe(`${'a'.repeat(23)}…`)
    expect(accountIdLine(zone('123456789012', 128))).toBe('1234567890…')
    expect(accountIdLine(zone('123456789012', 480, 80))).toBe('1234567…')
  })

  it('leaves no blank before the "…" of a cut', () => {
    expect(accountIdLine(zone('123456789 12345', 130))).toBe('123456789…')
  })

  it('keeps three letters before the "…" however narrow the zone, and an id that would lose one letter alone stays whole', () => {
    expect(accountIdLine(zone('123456789012', 20))).toBe('123…')
    expect(accountIdLine(zone('1234', 20))).toBe('1234')
    expect(accountIdLine(zone('12', 20))).toBe('12')
  })

  it('counts by the depth of a zone that is turned a quarter, which is where its title lies', () => {
    const turned = { ...zone('123456789012'), rotation: 90, size: { width: 480, depth: 122, height: 2 } }
    expect(accountIdLine(turned)).toBe('123456789…')
    expect(accountIdLine({ ...turned, rotation: 180 })).toBe('123456789012')
  })

  it('keeps a letter whole: a base is not parted from the marks that join it', () => {
    const accented = `e${made(0x0301)}`
    const id = accented.repeat(20)
    expect(accountIdLine(zone(id))).toBe(`${accented.repeat(17)}…`)
    expect(accountIdLine(zone(id, 191))).toBe(`${accented.repeat(6)}…`)
    const family = made(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467)
    expect(accountIdLine(zone(family.repeat(5), 20))).toBe(`${family.repeat(3)}…`)
  })

  it('of letters written from right to left is one line that is cut the same way, with no mark of direction', () => {
    const hebrew = Array.from({ length: 40 }, (_, at) => made(0x05d0 + (at % 22))).join('')
    const line = accountIdLine(zone(`${made(0x202e)}${hebrew}`))!
    expect(lettersOf(line)).toBe(32)
    expect(line).toBe(`${hebrew.slice(0, 31)}…`)
    for (const code of [0x0a, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]) expect(line).not.toContain(made(code))
  })

  it('is nothing for a zone with no id and for a shape that is no account zone', () => {
    expect(accountIdLine(zone())).toBeUndefined()
    expect(accountIdLine({ ...zone('123456789012'), concept: 'service' })).toBeUndefined()
  })
})
