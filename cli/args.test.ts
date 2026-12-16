import { afterEach, describe, expect, it } from 'vitest'
import { compact, flag, joinNegativeValues, keyValues, list, names, number, oneOf, point, readOps, size, text } from './args'
import type { Parsed } from './args'
import { EXIT, UsageError } from './errors'

describe('joinNegativeValues', () => {
  const options = { at: { type: 'string' }, label: { type: 'string' }, dashed: { type: 'boolean' } } as const

  it('joins a negative number to the string option before it', () => {
    expect(joinNegativeValues(['--at', '-40,-280', 'x'], options)).toEqual(['--at=-40,-280', 'x'])
    expect(joinNegativeValues(['--at', '-.5,2'], options)).toEqual(['--at=-.5,2'])
  })

  it('leaves everything else as it was', () => {
    expect(joinNegativeValues(['--at', '40,80', '--label', '-h'], options)).toEqual(['--at', '40,80', '--label', '-h'])
    expect(joinNegativeValues(['--dashed', '-5'], options)).toEqual(['--dashed', '-5'])
    expect(joinNegativeValues(['--at=-1,-2'], options)).toEqual(['--at=-1,-2'])
  })

  it('does not look past --', () => {
    expect(joinNegativeValues(['a', '--', '--at', '-1,2'], options)).toEqual(['a', '--', '--at', '-1,2'])
  })
})

describe('reading values', () => {
  const args: Parsed = { values: { label: 'Orders', dashed: true, option: ['a=1', 'b=2'], off: false }, positionals: [] }

  it('reads by type and ignores the wrong one', () => {
    expect(text(args, 'label')).toBe('Orders')
    expect(text(args, 'dashed')).toBeUndefined()
    expect(flag(args, 'dashed')).toBe(true)
    expect(flag(args, 'off')).toBe(false)
    expect(flag(args, 'label')).toBeUndefined()
    expect(list(args, 'option')).toEqual(['a=1', 'b=2'])
    expect(list(args, 'label')).toEqual([])
  })

  it('names: a list typed with commas, the blanks round each name dropped; nothing where the option was not typed', () => {
    const typed = (shapes: string): Parsed => ({ values: { shapes }, positionals: [] })
    expect(names(typed('Orders, Orders DB ,n4'), 'shapes')).toEqual(['Orders', 'Orders DB', 'n4'])
    expect(names(typed('Orders'), 'shapes')).toEqual(['Orders'])
    expect([names(typed(''), 'shapes'), names(typed(','), 'shapes'), names(typed(' , ,'), 'shapes')]).toEqual([[], [], []])
    expect([names(args, 'shapes'), names(args, 'dashed')]).toEqual([undefined, undefined])
  })

  it('number: checks the range and wholeness', () => {
    expect(number(undefined, '--port')).toBeUndefined()
    expect(number('4317', '--port', { min: 0, max: 65535, integer: true })).toBe(4317)
    expect(number('-2.5', '--x')).toBe(-2.5)
    expect(() => number('abc', '--port')).toThrow(/--port must be a number, not "abc"/)
    expect(() => number('', '--port')).toThrow(UsageError)
    expect(() => number('1.5', '--port', { integer: true })).toThrow(/whole number/)
    expect(() => number('70000', '--port', { max: 65535 })).toThrow(/at most 65535/)
    expect(() => number('-1', '--port', { min: 0 })).toThrow(/at least 0/)
  })

  it('point: x,z or auto', () => {
    expect(point(undefined)).toBeUndefined()
    expect(point('auto')).toBe('auto')
    expect(point('AUTO')).toBe('auto')
    expect(point('240,-80')).toEqual({ x: 240, z: -80 })
    expect(point(' 1.5 , 2 ')).toEqual({ x: 1.5, z: 2 })
    for (const bad of ['240', '1,2,3', 'a,b', '1,', ',']) expect(() => point(bad)).toThrow(/--at takes two numbers/)
  })

  it('size: width x depth, optionally x height', () => {
    expect(size(undefined)).toBeUndefined()
    expect(size('200x100')).toEqual({ width: 200, depth: 100 })
    expect(size('200X100x60')).toEqual({ width: 200, depth: 100, height: 60 })
    for (const bad of ['200', '1x2x3x4', 'axb', '10x', '-1x5']) expect(() => size(bad)).toThrow(/--size takes width x depth/)
  })

  it('oneOf: ignores case, lists what is allowed', () => {
    expect(oneOf(undefined, '--routing', ['a', 'b'])).toBeUndefined()
    expect(oneOf('Curved', '--routing', ['orthogonal', 'straight', 'curved'])).toBe('curved')
    expect(() => oneOf('wavy', '--routing', ['orthogonal', 'straight', 'curved'])).toThrow(/--routing must be one of orthogonal, straight, curved; got "wavy"/)
  })

  it('usage errors exit with 2', () => {
    try {
      number('x', '--port')
    } catch (error) {
      expect((error as UsageError).exit).toBe(EXIT.usage)
    }
  })
})

describe('keyValues', () => {
  it('reads JSON values, falls back to text, and nests dotted keys', () => {
    expect(keyValues(['duration=4', 'perLayer=false', 'pageSize=a4', 'viewport.width=1200', 'viewport.height=800', 'motion={"orbit":true}', 'title=A = B'])).toEqual({
      duration: 4,
      perLayer: false,
      pageSize: 'a4',
      viewport: { width: 1200, height: 800 },
      motion: { orbit: true },
      title: 'A = B',
    })
  })

  it('refuses a pair with no key', () => {
    expect(() => keyValues(['novalue'])).toThrow(/--option takes key=value/)
    expect(() => keyValues(['=3'])).toThrow(UsageError)
  })

  /** A made name that no code reads: each row asks a new empty object for it, and it is taken off every object after each row. */
  const MADE = 'madeForTheseRows'
  const ofEveryObject = (): unknown => ({} as Record<string, unknown>)[MADE]
  afterEach(() => {
    delete (Object.prototype as Record<string, unknown>)[MADE]
  })

  it.each([
    [`__proto__.${MADE}=1`, '__proto__'],
    [`a.__proto__.${MADE}=1`, '__proto__'],
    [`constructor.prototype.${MADE}=1`, 'constructor'],
    [`a.prototype.${MADE}=1`, 'prototype'],
    ['a.constructor=1', 'constructor'],
    ['__proto__=1', '__proto__'],
    [`__proto__={"${MADE}":1}`, '__proto__'],
  ])('refuses the key of %s: no part of a key is named %s', (pair, part) => {
    let said: unknown
    try {
      keyValues(['duration=4', pair])
    } catch (error) {
      said = error
    }
    expect(said).toBeInstanceOf(UsageError)
    expect((said as UsageError).message).toBe(`--option takes no key named "${part}"; got ${JSON.stringify(pair)}.`)
    expect(ofEveryObject()).toBeUndefined()
  })

  it('names the option it was handed in the sentence', () => {
    expect(() => keyValues([`__proto__.${MADE}=1`], '--answer')).toThrow(`--answer takes no key named "__proto__"; got "__proto__.${MADE}=1".`)
    expect(ofEveryObject()).toBeUndefined()
  })

  it('reads every other name as a key of the answer itself: toString, hasOwnProperty, a longer word that holds one of the three names, other capitals', () => {
    const read = keyValues(['toString=1', `hasOwnProperty.${MADE}=1`, 'prototypes=2', 'Constructor=3', 'my__proto__=4'])
    expect(Object.entries(read)).toEqual([
      ['toString', 1],
      ['hasOwnProperty', { [MADE]: 1 }],
      ['prototypes', 2],
      ['Constructor', 3],
      ['my__proto__', 4],
    ])
    expect(ofEveryObject()).toBeUndefined()
  })
})

describe('readOps', () => {
  it('takes a list or { ops }', () => {
    expect(readOps('[{"op":"layout"}]', 'ops.json')).toEqual([{ op: 'layout' }])
    expect(readOps('{"ops":[{"op":"layout"}]}', 'ops.json')).toEqual([{ op: 'layout' }])
    expect(readOps('[]', 'ops.json')).toEqual([])
  })

  it('says what is wrong and where', () => {
    expect(() => readOps('{nope', 'Standard input')).toThrow(/Standard input is not valid JSON/)
    expect(() => readOps('{"op":"layout"}', 'ops.json')).toThrow(/ops\.json must hold a list of operations/)
    expect(() => readOps('"layout"', 'ops.json')).toThrow(UsageError)
  })

  it('refuses a field beside "ops" and names it', () => {
    expect(() => readOps('{"ops":[],"note":"x"}', 'ops.json')).toThrow(UsageError)
    expect(() => readOps('{"ops":[],"note":"x"}', 'ops.json')).toThrow(/^ops\.json holds "note" beside "ops": it must hold the list of operations and nothing else\.$/)
    expect(() => readOps('{"a":1,"b":2,"c":3,"ops":[],"d":4,"e":5,"f":6,"g":7}', 'Standard input')).toThrow(
      'Standard input holds "a", "b", "c", "d", "e" and 2 more beside "ops"',
    )
    expect(readOps('{"ops":[]}', 'ops.json')).toEqual([])
  })

  it('names the option of apply for a field that the API reads beside the list', () => {
    expect(() => readOps('{"ops":[{"op":"layout"}],"dryRun":true}', 'ops.json')).toThrow(/holds "dryRun" beside "ops": .* "apply" takes --dry-run\.$/)
    expect(() => readOps('{"id":"x","ops":[],"ifRevision":3}', 'ops.json')).toThrow(/holds "id", "ifRevision" beside "ops": .* "apply" takes --if-revision\.$/)
    expect(() => readOps('{"ops":[],"ifRevision":3,"dryRun":false}', 'ops.json')).toThrow(/"apply" takes --if-revision\. .* "apply" takes --dry-run\.$/)
  })

  it('names no option for a field called like a property of every object', () => {
    expect(() => readOps('{"ops":[],"constructor":1}', 'ops.json')).toThrow(/holds "constructor" beside "ops": [^-]*nothing else\.$/)
  })
})

describe('compact', () => {
  it('drops what was not given and keeps falsy values that were', () => {
    expect(compact({ op: 'addShape', label: undefined, locked: false, lift: 0, layer: '' })).toEqual({ op: 'addShape', locked: false, lift: 0, layer: '' })
  })
})
