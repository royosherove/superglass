import { describe, expect, it, vi } from 'vitest'
import { chanceOf } from '../testing/honestWords'
import { PLANTUML_LIMITS } from './limits'
import { callAt } from './macroCall'

const QUOTE = "'"
const NAME = 'Rel'

/** What `read` gives, and how often it looked for an apostrophe meanwhile: the search for closing single quotes looks once for each later one. */
function withLooks<T>(read: () => T): { read: T; looks: number } {
  const asked = vi.spyOn(String.prototype, 'indexOf')
  const got = read()
  const looks = asked.mock.calls.filter(([sought]) => sought === QUOTE).length
  asked.mockRestore()
  return { read: got, looks }
}

/** A call of as many arguments as a line is read to, each opening single quotes that nothing closes, then apostrophes alone up to `length` signs. */
const neverClosed = (length: number): string => `${NAME}(${`${QUOTE}a,`.repeat(PLANTUML_LIMITS.macroArguments)}`.padEnd(length, QUOTE)

const oneOf = <T>(chance: () => number, of: readonly T[]): T => of[Math.floor(chance() * of.length)]

const SIGNS = [QUOTE, QUOTE, QUOTE, ',', ',', ')', '(', ' ', '\t', '"', '$', '=', '{', '#', '/', 'a', 'b']
const ARGUMENTS = [`${QUOTE}a b`, `${QUOTE}it${QUOTE}s so${QUOTE}`, `${QUOTE}c, d${QUOTE} `, '"e, f"', `$tag=${QUOTE}g`, `$link = ${QUOTE}h${QUOTE}`, 'i j', QUOTE, `k${QUOTE}`, '']
/** Arguments after which no argument ends at an apostrophe: single quotes that open before them stay open. */
const NEVER_CLOSING = [`${QUOTE}a b`, `$tag=${QUOTE}g`, `${QUOTE}it${QUOTE}s so`, `l${QUOTE}m`, 'i j', '"e, f"']
const TAILS = ['', ' {', ` ${QUOTE} said`, ` /${QUOTE} said`, ' #teal', ' x']

/** A line that calls `NAME`, of three makes by turns: signs by chance, whole arguments, and arguments whose single quotes nothing closes; the last two with a tail. */
function lineByChance(chance: () => number, at: number): string {
  const make = at % 3
  const count = 1 + Math.floor(chance() * (make === 0 ? 40 : 9))
  const pieces = Array.from({ length: count }, () => oneOf(chance, [SIGNS, ARGUMENTS, NEVER_CLOSING][make]))
  return make === 0 ? `${NAME}(${pieces.join('')}` : `${NAME}(${pieces.join(', ')})${oneOf(chance, TAILS)}`
}

describe('the call of a PlantUML macro line', () => {
  it('looks at each apostrophe of a line once, however many arguments open single quotes that nothing closes', () => {
    const line = neverClosed(10_000)
    const remembered = withLooks(() => callAt(line, NAME.length))
    const forgotten = withLooks(() => callAt(line, NAME.length, false))
    expect(remembered.read).toBeNull()
    expect(remembered.looks).toBeGreaterThan(line.length / 2)
    expect(remembered.looks).toBeLessThanOrEqual(line.length)
    expect(forgotten.looks).toBeGreaterThan((PLANTUML_LIMITS.macroArguments - 1) * remembered.looks)
  })

  it('reads 2,000 lines made by chance to the same calls whether or not a search that found no close is remembered', () => {
    const chance = chanceOf(2378)
    const lines = Array.from({ length: 2000 }, (_, at) => lineByChance(chance, at))
    const pairs = lines.map((line) => ({ line, remembered: withLooks(() => callAt(line, NAME.length)), forgotten: withLooks(() => callAt(line, NAME.length, false)) }))
    expect(pairs.filter((pair) => JSON.stringify(said(pair.remembered.read)) !== JSON.stringify(said(pair.forgotten.read))).map((pair) => pair.line)).toEqual([])
    const spared = pairs.filter((pair) => pair.remembered.looks < pair.forgotten.looks)
    expect(pairs.filter((pair) => pair.remembered.read !== null).length).toBeGreaterThan(600)
    expect(spared.length).toBeGreaterThan(250)
    expect(spared.filter((pair) => pair.remembered.read !== null).length).toBeGreaterThan(200)
  })
})

/** A call as plain data, its arguments by keyword in their order. */
function said(call: ReturnType<typeof callAt>): unknown {
  return call === null ? null : { ...call, named: [...call.named] }
}
