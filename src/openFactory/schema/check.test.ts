import { describe, expect, it } from 'vitest'
import { readYaml } from '../../yaml'
import type { YamlValue } from '../../yaml'
import { judge } from './check'
import type { Finding, Schema } from './check'

/** A text of YAML as the reader hands it on. */
function written(text: string): YamlValue {
  const read = readYaml(text)
  if ('refused' in read || read.value === null) throw new Error(`not read: ${JSON.stringify(read)}`)
  return read.value
}

/** What `schema` refuses in a text of YAML; `others`: the schemas of other files, by their names. */
function refused(schema: Schema, text: string, others: Record<string, Schema> = {}): Finding[] {
  const found: Finding[] = []
  judge(written(text), [{ file: 'own.json', schema }], [], new Map(Object.entries({ 'own.json': schema, ...others })), (finding) => found.push(finding))
  return found
}

/** A mapping that takes the key `name`, keys that begin with x-, and no other. */
const SHUT: Schema = { properties: { name: {} }, patternProperties: { '^x-': {} }, additionalProperties: false }

describe('the keys that a mapping may have', () => {
  it('additionalProperties false refuses a key that properties does not name, with its line', () => {
    expect(refused(SHUT, 'name: a\nalias: b')).toEqual([{ kind: 'unknownKey', keys: ['alias'], line: 2 }])
  })

  it('patternProperties: a key that begins with x- is never refused', () => {
    expect(refused(SHUT, 'x-note: a\nx-: b')).toEqual([])
  })

  it('a schema that does not shut other keys out refuses none', () => {
    expect(refused({ properties: { name: {} } }, 'alias: b')).toEqual([])
    expect(refused({ properties: { name: {} }, additionalProperties: true }, 'alias: b')).toEqual([])
  })

  it('a schema with a pattern other than the one for x- refuses no key: no such pattern is run', () => {
    expect(refused({ ...SHUT, patternProperties: { '^x-': {}, '^(a+)+$': {} } }, 'alias: b')).toEqual([])
  })

  it('a key of a file is looked up as a key, never as a property of an object', () => {
    expect(refused(SHUT, '__proto__: a\nconstructor: b\ntoString: c\nhasOwnProperty: d')).toEqual([
      { kind: 'unknownKey', keys: ['__proto__'], line: 1 },
      { kind: 'unknownKey', keys: ['constructor'], line: 2 },
      { kind: 'unknownKey', keys: ['toString'], line: 3 },
      { kind: 'unknownKey', keys: ['hasOwnProperty'], line: 4 },
    ])
    expect(refused({ required: ['name'] }, 'constructor: b')).toEqual([{ kind: 'missingKey', keys: ['name'], line: null }])
  })
})

describe('the keys that a mapping must have', () => {
  it('required: a key that is missing at the top of a file has no line', () => {
    expect(refused({ required: ['name', 'to'] }, 'to: a')).toEqual([{ kind: 'missingKey', keys: ['name'], line: null }])
  })

  it('required: a key that is missing under another key has the line where its mapping begins', () => {
    expect(refused({ properties: { start: { required: ['to'] } } }, 'name: a\nstart:\n  from: b')).toEqual([{ kind: 'missingKey', keys: ['start', 'to'], line: 3 }])
  })

  it('required asks nothing of a value that is no mapping', () => {
    expect(refused({ properties: { start: { required: ['to'] } } }, 'start: now')).toEqual([])
    expect(refused({ properties: { start: { required: ['to'] } } }, 'start:\n  - now')).toEqual([])
  })
})

describe('a value that is fixed', () => {
  const VERSION: Schema = { properties: { schemaVersion: { const: '0.1' } } }
  const ROLE: Schema = { properties: { role: { enum: ['foreman', 'review', null] } } }

  it('const refuses another text, and says what was written and what is taken', () => {
    expect(refused(VERSION, 'schemaVersion: v1alpha1')).toEqual([{ kind: 'otherValue', keys: ['schemaVersion'], line: 1, written: 'v1alpha1', asked: ['0.1'] }])
  })

  it('const takes its text as it was written, plain or in quotation marks', () => {
    expect(refused(VERSION, 'schemaVersion: 0.1')).toEqual([])
    expect(refused(VERSION, 'schemaVersion: "0.1"')).toEqual([])
    expect(refused(VERSION, "schemaVersion: '0.1'")).toEqual([])
  })

  it('enum refuses a text that is none of its list, in whatever letters', () => {
    expect(refused(ROLE, 'role: FOREMAN')).toEqual([{ kind: 'otherValue', keys: ['role'], line: 1, written: 'FOREMAN', asked: ['foreman', 'review', null] }])
    expect(refused(ROLE, 'role: review')).toEqual([])
  })

  it.each(['role:', 'role: ~', 'role: null', 'role: Null', 'role: NULL'])('a plain text that may stand for nothing is not refused by a list or a fixed value: %s', (text) => {
    expect(refused(ROLE, text)).toEqual([])
    expect(refused({ properties: { role: { const: 'foreman' } } }, text)).toEqual([])
  })

  it('a fixed value that is no text is taken as a file writes it', () => {
    expect(refused({ properties: { on: { const: true }, count: { enum: [1, 2] } } }, 'on: true\ncount: 2')).toEqual([])
    expect(refused({ properties: { count: { enum: [1, 2] } } }, 'count: 3')).toEqual([{ kind: 'otherValue', keys: ['count'], line: 1, written: '3', asked: [1, 2] }])
  })

  it('a fixed value asks nothing of a list or of keys with values', () => {
    expect(refused(VERSION, 'schemaVersion:\n  - 0.2')).toEqual([])
    expect(refused(VERSION, 'schemaVersion:\n  is: 0.2')).toEqual([])
  })
})

describe('the walk goes down', () => {
  it('through properties, and names the keys from the top', () => {
    expect(refused({ properties: { defaults: { properties: { harness: SHUT } } } }, 'defaults:\n  harness:\n    name: a\n    host: b')).toEqual([{ kind: 'unknownKey', keys: ['defaults', 'harness', 'host'], line: 4 }])
  })

  it('through additionalProperties where it is a schema: what stands under any other key', () => {
    const stages: Schema = { properties: { stages: { additionalProperties: SHUT } } }
    expect(refused(stages, 'stages:\n  plan:\n    name: a\n  make:\n    worker: b')).toEqual([{ kind: 'unknownKey', keys: ['stages', 'make', 'worker'], line: 5 }])
  })

  it('through items: an item of a list is named by its number, counted from one', () => {
    expect(refused({ properties: { triggers: { items: SHUT } } }, 'triggers:\n  - name: a\n  - cron: b')).toEqual([{ kind: 'unknownKey', keys: ['triggers', 2, 'cron'], line: 3 }])
  })

  it('through $ref into $defs of the same file', () => {
    expect(refused({ properties: { start: { $ref: '#/$defs/shut' } }, $defs: { shut: SHUT } }, 'start:\n  alias: a')).toEqual([{ kind: 'unknownKey', keys: ['start', 'alias'], line: 2 }])
  })

  it('through $ref into another file, and from there on within that file', () => {
    const common: Schema = { $defs: { entry: { $ref: '#/$defs/shut' }, shut: SHUT } }
    expect(refused({ properties: { start: { $ref: 'common.json#/$defs/entry' } } }, 'start:\n  alias: a', { 'common.json': common })).toEqual([{ kind: 'unknownKey', keys: ['start', 'alias'], line: 2 }])
  })

  it('a $ref that names nothing asks nothing', () => {
    expect(refused({ properties: { start: { $ref: 'other.json#/$defs/shut' } }, $ref: '#/$defs/none' }, 'start:\n  alias: a')).toEqual([])
  })

  it('through allOf: every schema that it joins holds', () => {
    expect(refused({ allOf: [{ required: ['name'] }, { properties: { role: { const: 'foreman' } } }] }, 'role: cook')).toEqual([
      { kind: 'otherValue', keys: ['role'], line: 1, written: 'cook', asked: ['foreman'] },
      { kind: 'missingKey', keys: ['name'], line: null },
    ])
  })

  it('a key that two joined schemas refuse or ask for is said once', () => {
    expect(refused({ allOf: [SHUT, SHUT, { required: ['name'] }], required: ['name'] }, 'alias: a')).toEqual([
      { kind: 'unknownKey', keys: ['alias'], line: 1 },
      { kind: 'missingKey', keys: ['name'], line: null },
    ])
  })
})

describe('the walk stops', () => {
  it.each(['anyOf', 'oneOf'])('at a choice: nothing under %s is judged', (choice) => {
    expect(refused({ [choice]: [SHUT, { required: ['name'] }] }, 'alias: a')).toEqual([])
  })

  it('at not, and at if with then and else', () => {
    expect(refused({ not: { required: ['name'] }, if: SHUT, then: { required: ['name'] }, else: { required: ['name'] } }, 'alias: a')).toEqual([])
  })

  it('where a schema names itself', () => {
    expect(refused({ $ref: '#', required: ['name'] }, 'alias: a')).toEqual([{ kind: 'missingKey', keys: ['name'], line: null }])
    expect(refused({ $ref: '#/$defs/a', $defs: { a: { $ref: '#/$defs/b' }, b: { allOf: [{ $ref: '#/$defs/a' }] } } }, 'alias: a')).toEqual([])
  })

  it('no deeper than the value: a stage inside a stage ends with the file', () => {
    const stage: Schema = { $defs: { stage: { properties: { stages: { additionalProperties: { $ref: '#/$defs/stage' } } }, required: ['worker'] } }, $ref: '#/$defs/stage' }
    expect(refused(stage, 'worker: a\nstages:\n  one:\n    worker: b\n    stages:\n      two:\n        to: end')).toEqual([{ kind: 'missingKey', keys: ['stages', 'one', 'stages', 'two', 'worker'], line: 7 }])
  })
})

describe('the order of what is found', () => {
  it('is that of the lines, a missing key after the others of its mapping', () => {
    const schema: Schema = { ...SHUT, required: ['name'], properties: { name: {}, start: { ...SHUT, required: ['name'] } } }
    expect(refused(schema, 'alias: a\nstart:\n  to: b\nlast: c').map(({ kind, keys }) => `${kind} ${keys.join('.')}`)).toEqual(['unknownKey alias', 'unknownKey start.to', 'missingKey start.name', 'unknownKey last', 'missingKey name'])
  })
})
