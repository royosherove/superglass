import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { withoutTagMarks } from '../model/line'
import { everyText, inNumbers } from '../model/testing/everyText'
import { regionFlag } from '../model/testing/tagBlock'
import { UNSEEN } from './factoryText'
import { OBEYED, showLines } from './fields'
import { tailLine } from './tailLine'
import { quotedName } from './traces'
import { withoutUnseen } from './unseen'

const units = (...codes: number[]): string => String.fromCharCode(...codes)

/** The marks that a name out of a trace does not keep, as a class of a property said them. */
const UNSEEN_AS_IT_WAS = /[\p{Cc}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu

describe('the marks that a name out of a trace does not keep, written by their ranges', () => {
  it('are, of every unit there is, the ones that the class of a property says: 77 marks', () => {
    let marks = 0
    const otherwise: string[] = []
    for (let unit = 0; unit <= 0xffff; unit += 1) {
      const is = units(unit).search(UNSEEN) === 0
      if (is) marks += 1
      if (is !== (units(unit).search(UNSEEN_AS_IT_WAS) === 0)) otherwise.push(unit.toString(16))
    }
    expect({ marks, otherwise }).toEqual({ marks: 77, otherwise: [] })
  })

  it('leave out no character of a higher plane: none of them is a control', () => {
    let controls = 0
    for (let point = 0x10000; point <= 0x10ffff; point += 1) if (/\p{Cc}/u.test(String.fromCodePoint(point))) controls += 1
    expect(controls).toBe(0)
  })
})

describe('a name out of a trace, made one line in one walk and held against one replace after another', () => {
  // A space, a tab (a control), the space that does not break, a mark of direction, a letter, the two halves of a tag letter and a whole flag.
  const ALPHABET = [' ', '\t', units(0xa0), units(0x202e), 'x', units(0xdb40), units(0xdc61), regionFlag('gbeng')]
  function quotedAsItWas(text: string): string {
    const flat = withoutTagMarks(text.replace(UNSEEN_AS_IT_WAS, ' ')).replace(/\s+/g, ' ').trim()
    if (flat.length <= 200) return JSON.stringify(flat)
    let head = flat.slice(0, 199)
    const last = head.charCodeAt(head.length - 1)
    if (last >= 0xd800 && last <= 0xdbff) head = head.slice(0, -1)
    return JSON.stringify(`${head.trimEnd()}…`)
  }

  it('says every text of up to six letters of an alphabet of eight as the replaces did: 299,593 texts', () => {
    const otherwise: string[] = []
    const texts = everyText(ALPHABET, 6, (text) => {
      if (quotedName(text) !== quotedAsItWas(text) && otherwise.length < 3) otherwise.push(inNumbers(text))
    })
    expect({ texts, otherwise }).toEqual({ texts: 299_593, otherwise: [] })
  }, 120_000)
})

describe('a line of an agent, made one line in one walk and held against the replace', () => {
  // A space, a line feed, a tab, the blank of braille, the space that does not break, a control that is written out, a letter and half of a pair.
  const ALPHABET = [' ', '\n', '\t', units(0x2800), units(0xa0), units(0x1b), 'x', units(0xd83d)]
  const flatAsItWas = (text: string): string => text.replace(/[\s\u2800]+/gu, ' ').trim()

  it('says every text of up to six letters of an alphabet of eight as the replace did: 299,593 texts', () => {
    const otherwise: string[] = []
    const texts = everyText(ALPHABET, 6, (text) => {
      const flat = flatAsItWas(text)
      // A line within its bound is said whole; a longer one is cut as the line that the replace made of it is cut.
      const was = flat.length <= 120 ? showLines(flat) : tailLine(flat)
      if (tailLine(text) !== was && otherwise.length < 3) otherwise.push(inNumbers(text))
    })
    expect({ texts, otherwise }).toEqual({ texts: 299_593, otherwise: [] })
  }, 120_000)
})

describe('a text without what nobody sees, in one walk and held against one replace after another', () => {
  // A letter, a mark of the list, the selectors of an emoji and of plain text, a selector of the list, a sign that is a pictograph, both
  // halves of a face, both halves of a selector of a higher plane, both halves of a mark of the list in a higher plane.
  const ALPHABET = ['x', units(0x200b), units(0xfe0f), units(0xfe0e), units(0xfe00), units(0xa9), units(0xd83d), units(0xde00), units(0xdb40), units(0xdd00), units(0xd82f), units(0xdca0)]
  const asItWas = (text: string): string => text.replace(/\p{Cs}/gu, '').replace(OBEYED, '').replace(/(?<!\p{Extended_Pictographic})\p{Variation_Selector}+/gu, '')

  it('answers every text of up to five letters of an alphabet of twelve as the replaces did: 271,453 texts', () => {
    const otherwise: string[] = []
    const texts = everyText(ALPHABET, 5, (text) => {
      if (withoutUnseen(text) !== asItWas(text) && otherwise.length < 3) otherwise.push(inNumbers(text))
    })
    expect({ texts, otherwise }).toEqual({ texts: 271_453, otherwise: [] })
  }, 120_000)

  it('answers as the replaces did where a character stands at the end of a block of 16,384 units that the walk writes', () => {
    const probes = [units(0xd83d, 0xde00), units(0xd83d, 0xde00, 0xfe0f, 0xfe0f), units(0x200b, 0x78), units(0xd83d), units(0xa9, 0x200b, 0xfe0f), units(0xdb40, 0xdd00, 0x78)]
    const otherwise: string[] = []
    for (let letters = 16_380; letters <= 16_388; letters += 1) {
      for (const probe of probes) {
        // A mark of the list first, so that the text is walked.
        const text = `${units(0x200b)}${'x'.repeat(letters)}${probe}xx${probe}`
        if (withoutUnseen(text) !== asItWas(text)) otherwise.push(`${letters}: ${inNumbers(probe)}`)
      }
    }
    expect(otherwise).toEqual([])
  })
})

describe('what a long text costs where it is made one line', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    ['a name out of a trace', quotedName],
    ['a line of an agent', tailLine],
    ['a text without what nobody sees', withoutUnseen],
  ])('reads 200,000 units of tabs and marks that nobody sees between letters as %s with no replace of a text that long', (_name, said) => {
    const text = units(0x09, 0x78, 0x200b, 0x78).repeat(50_000)
    const replaced = vi.spyOn(String.prototype, 'replace')
    said(text)
    expect(replaced.mock.contexts.filter((context) => typeof context === 'string' && context.length >= text.length / 2)).toHaveLength(0)
  })

  it('makes 32,000,000 units of each make one line by both rules in a process whose heap is 256 MB', () => {
    // A process of its own: the bound is on its memory, and a cleaning that costs memory by the match ends on it.
    // It can load the walk alone (a leaf that imports nothing), so the two rules are handed to it as their files write them.
    const script = [
      `const { cleanerOf } = await import(process.argv[1])`,
      `const cleaners = [cleanerOf({ blanks: new RegExp(process.argv[2] + '|\\\\s'), tagBlock: true }), cleanerOf({ blanks: /[\\s\\u2800]/ })]`,
      `const of = (...codes) => String.fromCharCode(...codes).repeat(32_000_000 / codes.length)`,
      `const left = [of(0x09, 0x78), of(0x09), of(0xdb40, 0xdc61), of(0x2800)].flatMap((text) => cleaners.map((clean) => clean(text).length))`,
      `process.stdout.write(left.join(' '))`,
    ].join('\n')
    const line = fileURLToPath(new URL('../model/line.ts', import.meta.url))
    // The process has a bound of time of its own: the wait for it is one synchronous call, which the bound of the row cannot cut.
    const cleaned = spawnSync(process.execPath, ['--max-old-space-size=256', '--experimental-strip-types', '--input-type=module', '-e', script, line, UNSEEN.source], { env: {}, encoding: 'utf8', timeout: 60_000 })
    expect({ status: cleaned.status, stdout: cleaned.stdout }).toEqual({ status: 0, stdout: '32000000 32000000 1 1 0 32000000 32000000 1' })
  }, 120_000)
})
