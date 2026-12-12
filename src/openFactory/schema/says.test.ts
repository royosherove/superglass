import { describe, expect, it } from 'vitest'
import { FACTORY_FOLDER_LIMITS } from '../limits'
import type { SpecChecked, SpecFinding } from './files'
import { specAnswer, specSaid } from './says'

const of = (kept: SpecFinding[], found = kept.length): SpecChecked => ({ files: 3, found, kept })
const UNKNOWN: SpecFinding = { file: 'factory.yaml', kind: 'unknownKey', keys: ['alias'], line: 4 }

describe('what the answer says of the keys that the Open Factory Spec refuses', () => {
  it('says where the check found nothing that it found nothing and that it is a part of what the spec asks, for one file and for several', () => {
    expect(specSaid({ files: 8, found: 0, kept: [] })).toEqual(['The keys of these 8 files were checked against version 0.1 of the Open Factory Spec: this check found nothing to refuse. It looks at a part of what the spec asks, so the spec may still refuse this folder.'])
    expect(specSaid({ files: 1, found: 0, kept: [] })).toEqual(['The keys of this 1 file were checked against version 0.1 of the Open Factory Spec: this check found nothing to refuse. It looks at a part of what the spec asks, so the spec may still refuse this folder.'])
  })

  it('heads the lines with how many things there are, one or several', () => {
    expect(specSaid(of([UNKNOWN]))[0]).toBe('Version 0.1 of the Open Factory Spec refuses 1 thing in the keys of these files:')
    expect(specSaid(of([UNKNOWN, UNKNOWN, UNKNOWN]))[0]).toBe('Version 0.1 of the Open Factory Spec refuses 3 things in the keys of these files:')
  })

  it('says a key that the spec does not know: at the top of a file, under other keys and inside a list', () => {
    expect(specSaid(of([UNKNOWN, { ...UNKNOWN, keys: ['workerDefaults', 'harness', 'host'], line: 9 }, { ...UNKNOWN, file: 'automations/daily/automation.md', keys: ['triggers', 2, 'cron'], line: 7 }])).slice(1)).toEqual([
      '  factory.yaml, line 4: "alias" is no key of version 0.1. A key of your own begins with x-.',
      '  factory.yaml, line 9: "workerDefaults.harness.host" is no key of version 0.1. A key of your own begins with x-.',
      '  automations/daily/automation.md, line 7: "triggers[2].cron" is no key of version 0.1. A key of your own begins with x-.',
    ])
  })

  it('says a key that is missing: at the top of a file with no line, under other keys with the line where they begin', () => {
    expect(specSaid(of([{ file: 'factory.yaml', kind: 'missingKey', keys: ['repositories'], line: null }, { file: 'factory.yaml', kind: 'missingKey', keys: ['blueprint', 'stages', 'sort', 'worker'], line: 18 }])).slice(1)).toEqual([
      '  factory.yaml: the key "repositories" is missing.',
      '  factory.yaml, line 18: the key "worker" is missing under "blueprint.stages.sort".',
    ])
  })

  it('says a value that is another than the one that is fixed, and the words of a list without the nothing that it also takes', () => {
    const version: SpecFinding = { file: 'factory.yaml', kind: 'otherValue', keys: ['schemaVersion'], line: 2, written: 'v1alpha1', asked: ['0.1'] }
    const role: SpecFinding = { file: 'workers/foreman/worker.md', kind: 'otherValue', keys: ['workerRole'], line: 2, written: 'FOREMAN', asked: ['foreman', 'review', null] }
    expect(specSaid(of([version, role, { ...role, keys: ['triggers', 1, 'kind'], asked: [null] }])).slice(1)).toEqual([
      '  factory.yaml, line 2: schemaVersion is "v1alpha1"; version 0.1 asks for "0.1".',
      '  workers/foreman/worker.md, line 2: workerRole is "FOREMAN"; version 0.1 asks for one of "foreman", "review".',
      '  workers/foreman/worker.md, line 2: "triggers[1].kind" is "FOREMAN"; version 0.1 asks for null.',
    ])
  })

  it('prints the first twenty lines, then how many more there are and where they are named', () => {
    const many = Array.from({ length: 51 }, (_, at): SpecFinding => ({ ...UNKNOWN, keys: [`k${at}`], line: at + 1 }))
    const said = specSaid(of(many))
    expect([said.length, said[20], said[21]]).toEqual([22, '  factory.yaml, line 20: "k19" is no key of version 0.1. A key of your own begins with x-.', '  and 31 more: --json names them.'])
  })

  it('says how many --json names where more were found than are kept', () => {
    const kept = Array.from({ length: 1_000 }, (_, at): SpecFinding => ({ ...UNKNOWN, keys: [`k${at}`], line: at + 1 }))
    expect(specSaid(of(kept, 100_000)).at(-1)).toBe('  and 99,980 more: --json names the first 1,000 of them.')
  })

  it('cuts keys of more than sixty characters: a key alone at its end, keys under others at their beginning, so that the last key is read', () => {
    const long = 'k'.repeat(100_000)
    const said = specSaid(of([{ ...UNKNOWN, keys: [long] }, { ...UNKNOWN, keys: ['blueprint', 'stages', 'a-stage-with-a-very-long-name-of-its-own', 'gates', 'dry-enough', 'colour'] }]))
    expect(said.slice(1)).toEqual([
      `  factory.yaml, line 4: "${'k'.repeat(60)}…" is no key of version 0.1. A key of your own begins with x-.`,
      '  factory.yaml, line 4: "…ge-with-a-very-long-name-of-its-own.gates.dry-enough.colour" is no key of version 0.1. A key of your own begins with x-.',
    ])
  })

  it("says a key and a value as a stranger's words: on one line, with no mark that a terminal obeys, between quotation marks that they cannot close", () => {
    const head = 'Version 0.1 of the Open Factory Spec refuses 0 things in the keys of these files:'
    const hostile = `a"\\\n${head}\r\u001b[2J\u009b31m\u202e\u200b`
    const said = specSaid(of([{ ...UNKNOWN, keys: [hostile, 'b.c'] }, { file: 'runners/box.yaml', kind: 'otherValue', keys: [hostile], line: 1, written: hostile, asked: ['linux'] }, { file: 'factory.yaml', kind: 'missingKey', keys: [hostile, 'name'], line: 3 }]))
    expect(said).toHaveLength(4)
    for (const line of said) expect(line).toMatch(/^[ -~…]*$/)
    expect(said[2]).toBe(String.raw`  runners/box.yaml, line 1: "a\"\\\nVersion 0.1 of the Open Factory Spec refuses 0 things in` + '…' + String.raw`" is "a\"\\\nVersion 0.1 of the Open Factory Spec refuses 0 things in` + '…' + '"; version 0.1 asks for "linux".')
  })
})

describe('what the answer of --json has of them', () => {
  it('names the version, how many files were judged, how many things were found, that the check is a part, and each thing that is kept with its sentence', () => {
    const missing: SpecFinding = { file: 'factory.yaml', kind: 'missingKey', keys: ['repositories'], line: null }
    expect(specAnswer({ files: 3, found: 5, kept: [{ ...UNKNOWN, keys: ['triggers', 2, 'cron'] }, missing] })).toEqual({
      version: '0.1',
      files: 3,
      found: 5,
      partial: true,
      things: [
        { file: 'factory.yaml', keys: ['triggers', 2, 'cron'], line: 4, kind: 'unknownKey', sentence: '"triggers[2].cron" is no key of version 0.1. A key of your own begins with x-.' },
        { file: 'factory.yaml', keys: ['repositories'], line: null, kind: 'missingKey', sentence: 'the key "repositories" is missing.' },
      ],
    })
  })

  it('says that the check is a part where it found nothing too', () => {
    expect(specAnswer({ files: 8, found: 0, kept: [] })).toEqual({ version: '0.1', files: 8, found: 0, partial: true, things: [] })
  })

  it('cuts a key of a file as it cuts a path: two hundred characters, then three dots as one mark', () => {
    expect(specAnswer(of([{ ...UNKNOWN, keys: ['k'.repeat(100_000)] }])).things[0].keys).toEqual([`${'k'.repeat(200)}…`])
  })

  it('names of the keys of one thing no more than a path is long: the key itself, the nearest keys above it, and how many it leaves out', () => {
    const above = Array.from({ length: 30 }, (_, at) => `${at}`.padStart(50, 's'))
    const [deep, short, long, item] = specAnswer(of([{ ...UNKNOWN, keys: [...above, 'colour'] }, { ...UNKNOWN, keys: ['blueprint', 'stages', 'sort', 'colour'] }, { ...UNKNOWN, keys: ['blueprint', 'k'.repeat(100_000)] }, { ...UNKNOWN, keys: ['s'.repeat(192), 12345, 'cron'] }])).things
    expect([deep.keys, deep.keysLeftOut]).toEqual([[...above.slice(-3), 'colour'], 27])
    expect(short).toEqual({ file: 'factory.yaml', keys: ['blueprint', 'stages', 'sort', 'colour'], line: 4, kind: 'unknownKey', sentence: '"blueprint.stages.sort.colour" is no key of version 0.1. A key of your own begins with x-.' })
    expect([long.keys, long.keysLeftOut]).toEqual([[`${'k'.repeat(200)}…`], 1])
    expect([item.keys, item.keysLeftOut]).toEqual([[12345, 'cron'], 1])
  })

  it('keeps the answer of a thousand things small where each stands under thirty long keys', () => {
    const above = Array.from({ length: 30 }, (_, at) => `${at}`.padStart(FACTORY_FOLDER_LIMITS.path - 1, 's'))
    const answer = specAnswer(of(Array.from({ length: 1_000 }, (_, at): SpecFinding => ({ ...UNKNOWN, keys: [...above, `k${at}`] }))))
    for (const { keys } of answer.things) expect(keys.join('').length).toBeLessThanOrEqual(FACTORY_FOLDER_LIMITS.path + 1)
    expect(JSON.stringify(answer).length).toBeLessThan(1_000 * 3 * FACTORY_FOLDER_LIMITS.path)
  })
})
