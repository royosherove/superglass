import { beforeEach, describe, expect, it, vi } from 'vitest'
import { parseRichText } from '../../ui/agent/textBlocks'
import { lineThatGoes, MOST_OF_THE_ROAD, ROOM_OF_THE_BEGINNING } from './lineThatGoes'
import { HONEST_NINE, NINE_STOPPED, ORDINARY_LINES, ORDINARY_TEXTS } from './testing/honestSaid'
import { CUT_WAYS, RUN_KINDS, TOLD_KINDS, UNSEEN_WAYS, holdsNone, madeUp, timesIn } from './testing/kindsByWays'
import type { Kind } from './testing/kindsByWays'
import { withoutUnseen } from './unseenSigns'
import { MOST_LINES, MOST_OF_A_LINE, THE_REST, whatIsRead } from './whatIsRead'
import { LEFT_OUT, withoutSecrets } from './withoutSecrets'

/** Every true call of the check of a file while a row runs, and the signs that it was handed, with each text. */
const file = vi.hoisted(() => ({ calls: 0, signs: 0, texts: [] as string[] }))

vi.mock('../../fromFile/secrets', async (original) => {
  const real = await original<typeof import('../../fromFile/secrets')>()
  return {
    ...real,
    seemsSecret: (name: string, text: string) => {
      file.calls++
      file.signs += text.length
      file.texts.push(text)
      return real.seemsSecret(name, text)
    },
  }
})

beforeEach(() => {
  file.calls = 0
  file.signs = 0
  file.texts = []
})

const KINDS: readonly Kind[] = [...TOLD_KINDS, ...RUN_KINDS]
const FIRST = 'First the builder.'
const LAST = 'Then the judge.'
/** A line that the check of a file stops, with a made-up value of its own. */
const stopped = (seed: number): string => `api_key: ${madeUp(20, seed)}`

/** The true calls of the check of a file for twenty lines at the most (236 for twenty lines that are each a find, in the two walks), and the signs handed to all checks: ninety-eight for each sign of the beginning. */
const CALLS_FOR_TWENTY = 240
const SIGNS_FOR_TWENTY = 98 * ROOM_OF_THE_BEGINNING

/** What goes of a text. Every row asks through here, so each line that goes is also freed once more as the road frees it: it comes back as it is. */
const goes = (text: string, turnEnded: 'done' | 'failed' | 'stopped' = 'done') => {
  const said = lineThatGoes(turnEnded, text, parseRichText)
  if (said !== null) expect(withoutSecrets(said.line, MOST_OF_THE_ROAD)).toBe(said.line)
  return said
}
const lineOf = (text: string): string | undefined => goes(text)?.line

describe('the part of an answer that the check is handed before it is read by a speech service', () => {
  it('is its first twenty lines and no more: a megabyte of lines that are each a find costs what twenty such lines cost', () => {
    const lines = Array.from({ length: 40_000 }, (_, at) => stopped(at))
    const megabyte = lines.join('\n')
    expect(megabyte.length).toBeGreaterThan(1_000_000)
    const asked = { times: 0, signs: 0 }
    expect(lineThatGoes('done', megabyte, parseRichText, asked)).toEqual({ line: `${LEFT_OUT} ${THE_REST}`, leftOut: true })
    const ofAMegabyte = { ...file, asked: { ...asked } }
    file.calls = 0
    file.signs = 0
    const twenty = { times: 0, signs: 0 }
    lineThatGoes('done', lines.slice(0, MOST_LINES).join('\n'), parseRichText, twenty)
    // A megabyte costs to the call what its first twenty lines cost.
    expect([ofAMegabyte.calls, ofAMegabyte.asked.times]).toEqual([file.calls, twenty.times])
    expect(ofAMegabyte.calls).toBeLessThanOrEqual(CALLS_FOR_TWENTY)
    expect(ofAMegabyte.asked.signs).toBeLessThanOrEqual(SIGNS_FOR_TWENTY)
    expect(Math.max(...ofAMegabyte.texts.map((text) => text.length))).toBeLessThanOrEqual(ROOM_OF_THE_BEGINNING)
  })

  it.each([
    ['a megabyte of lines that end in a hash', 20_000, ''],
    ['nineteen lines that end in a hash', MOST_LINES - 1, ''],
    ['nineteen lines of nearly 2,000 signs that end in a hash', MOST_LINES - 1, 'word '.repeat(385)],
  ])('stays within the same calls and signs for %s above a find', (_name, count, before) => {
    const text = [...Array.from({ length: count }, (_, at) => `${before}I pushed step ${at} as ${madeUp(40, at, 'abcdef0123456789')}`), stopped(1)].join('\n')
    const asked = { times: 0, signs: 0 }
    lineThatGoes('done', text, parseRichText, asked)
    expect(file.calls).toBeLessThanOrEqual(CALLS_FOR_TWENTY)
    expect(asked.signs).toBeLessThanOrEqual(SIGNS_FOR_TWENTY)
  })

  it('never holds a value that stands behind the twentieth line, or behind sign 2,000 of a line', () => {
    const value = madeUp(40, 7)
    const under = [...Array.from({ length: MOST_LINES }, (_, at) => `Step ${at + 1} is done.`), `api_key: ${value}`].join('\n')
    const far = `${'word '.repeat(MOST_OF_A_LINE / 5)}api_key: ${value}\n${stopped(3)}`
    for (const text of [under, far]) {
      const line = lineOf(text)
      expect(line).toMatch(/^(Step 1 is done\.|word word) /)
      expect(line?.endsWith(THE_REST)).toBe(true)
      expect(file.texts.some((handed) => handed.includes(value.slice(0, 8)))).toBe(false)
    }
    // No line behind a line that is longer than the bound is looked at.
    expect(file.texts.some((handed) => handed.includes('api_key'))).toBe(false)
  })

  it('reads a carriage return as the end of a line, alone and before a line feed', () => {
    for (const ends of ['\r\n', '\n']) expect(lineOf([FIRST, stopped(4), LAST].join(ends))).toBe(`${FIRST} ${LEFT_OUT} ${THE_REST}`)
    expect(lineOf([FIRST, LAST].join('\r'))).toBe(lineOf([FIRST, LAST].join('\n')))
  })

  it('says the sentence alone where lines are parted by a carriage return alone and the check of the text as it was written leaves anything out', () => {
    const texts = [[FIRST, stopped(4), LAST].join('\r'), [stopped(5), `Then ${madeUp(12, 77)} again.`].join('\r'), [FIRST, [stopped(6), LAST].join('\r')].join('\n')]
    for (const text of texts) {
      // The check of a whole text reads a carriage return alone as no end of a line: the page hands on no more than it does.
      const whole = withoutSecrets(text, ROOM_OF_THE_BEGINNING).split('\n')
      const line = lineOf(text)
      expect(whole).toContain(LEFT_OUT)
      expect(line).toBe(LEFT_OUT)
    }
  })
})

describe('a made-up secret in the first lines of an answer', () => {
  it('leaves no eight signs in a row of a value that lies over a line break inside one paragraph, with its blanks or without: every kind in both cut ways', () => {
    expect([KINDS.length, CUT_WAYS.length]).toEqual([32, 2])
    const open = KINDS.flatMap((one) =>
      CUT_WAYS.flatMap((way) => {
        const said = goes(way.lay(one).text)
        const line = said?.line ?? ''
        const holds = said?.leftOut === true && timesIn(line, LEFT_OUT) === 1 && holdsNone(line, one.value, withoutUnseen) && holdsNone(line.replace(/\s/g, ''), one.value, withoutUnseen)
        return holds ? [] : [`${one.kind}, ${way.way}`]
      }),
    )
    expect(open).toEqual([])
  })

  it('is found behind signs that draw nothing: every kind in both such ways', () => {
    const open = KINDS.flatMap((one) =>
      UNSEEN_WAYS.flatMap((way) => {
        const said = goes(way.lay(one).text)
        return said?.leftOut === true && holdsNone(said.line, one.value, withoutUnseen) ? [] : [`${one.kind}, ${way.way}`]
      }),
    )
    expect(open).toEqual([])
  })

  it('costs its line: the sentence stands once in its place and the rest is said as any answer is', () => {
    expect(goes([FIRST, stopped(5), LAST].join('\n'))).toEqual({ line: `${FIRST} ${LEFT_OUT} ${THE_REST}`, leftOut: true })
    expect(goes([stopped(6), LAST].join('\n'))).toEqual({ line: `${LEFT_OUT} ${LAST}`, leftOut: true })
    expect(goes([stopped(7), stopped(8)].join('\n'))).toEqual({ line: LEFT_OUT, leftOut: true })
  })

  it('that only the line as it is said shows is left out of that line, and the sentence is all that goes', () => {
    const value = madeUp(20, 9)
    const said = goes(`Set api_[key](/notes): ${value} there.`)
    expect(withoutSecrets(`Set api_[key](/notes): ${value} there.`, ROOM_OF_THE_BEGINNING)).toContain(value)
    expect(said).toEqual({ line: LEFT_OUT, leftOut: true })
  })
})

describe('an ordinary answer on its way to a speech service of the person', () => {
  const HONEST = [...HONEST_NINE, ...ORDINARY_LINES, ...ORDINARY_TEXTS]

  it('goes to the letter as it is read by the voice of the computer: 87 of 89 lines and texts, and the two that the check stops alone say the sentence', () => {
    const lost = HONEST.filter((text) => goes(text)?.leftOut === true)
    expect([HONEST.length, lost]).toEqual([89, NINE_STOPPED])
    for (const text of HONEST.filter((one) => !NINE_STOPPED.includes(one))) expect(goes(text)?.line ?? null).toBe(whatIsRead('done', parseRichText(text)))
    for (const text of NINE_STOPPED) expect(goes(text)).toEqual({ line: LEFT_OUT, leftOut: true })
  })

  it('says of a longer answer its first two sentences and the word for the rest, and of a failed turn the sentence under it', () => {
    expect(lineOf(`${FIRST} ${LAST} And a third.`)).toBe(`${FIRST} ${LAST} ${THE_REST}`)
    expect(goes('The agent stopped answering.', 'failed')).toEqual({ line: 'The agent stopped answering.', leftOut: false })
  })

  it('says the word for the rest where lines stand behind the twentieth, although the twenty are short', () => {
    const lines = Array.from({ length: MOST_LINES + 1 }, () => '')
    lines[0] = FIRST
    lines[MOST_LINES] = LAST
    expect(lineOf(lines.join('\n'))).toBe(`${FIRST} ${THE_REST}`)
    expect(lineOf(lines.slice(0, MOST_LINES).join('\n'))).toBe(FIRST)
  })

  it('raises no message where it writes the sentence itself', () => {
    expect(goes(`${FIRST}\n${LEFT_OUT}`)).toEqual({ line: `${FIRST} ${LEFT_OUT}`, leftOut: false })
  })

  it('is nothing, and the check is not asked, for a turn that was stopped; nothing for an empty answer and for code alone', () => {
    expect(goes(FIRST, 'stopped')).toBeNull()
    expect(file.calls).toBe(0)
    for (const text of ['', ' \n\n', ['```', 'const builder = 1', '```'].join('\n')]) expect(goes(text)).toBeNull()
  })
})
