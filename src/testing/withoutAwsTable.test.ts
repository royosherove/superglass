import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// The list that `npm run test:without-aws` runs (scripts/without-aws.mjs): the command itself is started by hand.
const ROOT = resolve(import.meta.dirname, '../..')
const ROWS = JSON.parse(readFileSync(resolve(ROOT, 'scripts/without-aws.table.json'), 'utf8')) as Array<{ why: string; files: string[] }>
const FILES = ROWS.flatMap((row) => row.files)

describe('the tests that run in a copy without the pack of AWS', () => {
  it('are files of tests that are there, each named once', () => {
    expect(FILES).not.toEqual([])
    expect(FILES.filter((file) => !/^src\/.*\.test\.tsx?$/.test(file) || !existsSync(resolve(ROOT, file)))).toEqual([])
    expect(new Set(FILES).size).toBe(FILES.length)
  })

  it('stand in rows that each say why', () => {
    expect(ROWS.filter((row) => !/^[A-Z].*\.$/.test(row.why) || row.files.length === 0)).toEqual([])
  })
})
