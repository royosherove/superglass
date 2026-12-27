import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { FIELD_EXAMPLES, NAME_EXAMPLES } from '../src/api/testing/opExamples'
import { opSchema } from './opAsSent'

/** The reading of one operation of `ops`: what it holds an operation to, and that it hands the operation on as it was sent. */

const many = z.array(opSchema)
const written = (json: string): unknown => JSON.parse(json)
const issuesOf = (sent: unknown): string[] => (many.safeParse(sent).error?.issues ?? []).map((issue) => `${issue.path.join('.')}: ${issue.message}`)

describe('an operation of ops is handed on as it was sent', () => {
  it('every example of every operation comes out the very record that went in, its inner records untouched', () => {
    const examples = [...Object.entries(FIELD_EXAMPLES), ...Object.entries(NAME_EXAMPLES)].flatMap(([op, list]) => list.map((fields) => ({ op, ...fields })))
    const read = many.parse(examples)
    expect(read).toHaveLength(examples.length)
    expect(examples.length).toBeGreaterThan(90)
    let keys = 0
    read.forEach((operation, place) => {
      expect(operation).toBe(examples[place])
      for (const [key, value] of Object.entries(operation as object)) {
        expect(value).toBe((examples[place] as Record<string, unknown>)[key])
        keys++
      }
    })
    expect(keys).toBe(examples.reduce((sum, example) => sum + Object.keys(example).length, 0))
  })

  it('a key called __proto__ that an operation holds as its own stays its own key, with its value', () => {
    const sent = written('{"op":"updateConnector","connector":"e1","bow":5,"__proto__":{"bow":9}}')
    const [read] = many.parse([sent]) as Record<string, unknown>[]
    expect(Object.keys(read)).toEqual(['op', 'connector', 'bow', '__proto__'])
    expect(Object.hasOwn(read, '__proto__')).toBe(true)
    expect(Object.getPrototypeOf(read)).toBe(Object.prototype)
    expect(read.bow).toBe(5)
  })

  it('an operation whose prototype holds a field has no such key of its own after the reading', () => {
    const sent = Object.assign(Object.create({ bow: 9 }) as object, { op: 'updateConnector', connector: 'e1' })
    const [read] = many.parse([sent]) as object[]
    expect(Object.keys(read)).toEqual(['op', 'connector'])
    expect(JSON.stringify(read)).toBe('{"op":"updateConnector","connector":"e1"}')
  })

  it.each([
    ['a name that is no operation', [{ op: 'bake' }], /^0\.op: Invalid option: expected one of "addLayer"\|"updateLayer"\|/],
    ['no name', [{ shape: 'kiln' }], /^0\.op: Invalid option: expected one of "addLayer"\|/],
    ['a number', [7], /^0: Invalid input: expected object, received number$/],
    ['a list', [[1]], /^0: Invalid input: expected object, received array$/],
    ['null', [null], /^0: Invalid input: expected object, received null$/],
  ])('%s in the place of an operation is refused once, by its place', (_name, sent, sentence) => {
    const issues = issuesOf(sent)
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatch(sentence)
  })

  it('10,000 operations pass in one walk: each entry of the list is read as often as each of 1,000', () => {
    const readsOf = (count: number): number => {
      let reads = 0
      const list = new Proxy(Array.from({ length: count }, () => ({ op: 'addShape' })), {
        get(target, key, receiver) {
          if (typeof key === 'string' && /^\d+$/.test(key)) reads++
          return Reflect.get(target, key, receiver) as unknown
        },
      })
      expect(many.parse(list)).toHaveLength(count)
      return reads
    }
    const [few, all] = [readsOf(1_000), readsOf(10_000)]
    expect(all).toBe(few * 10)
    expect(all).toBeLessThanOrEqual(20_000)
  })

  it('after all of it an empty record has no field of an operation and the prototype of every record no new key', () => {
    expect(({} as Record<string, unknown>).bow).toBeUndefined()
    expect(Object.keys(Object.prototype)).toEqual([])
    expect(Object.getOwnPropertyNames(Object.prototype)).not.toContain('bow')
  })
})
