import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { NOT_FOUND_HERE, guardRows, testFiles } from '../../scripts/guard-rows.mjs'
import { importsOf } from './imports'

/**
 * `npm run guards` runs the tests that read the source files of the whole repository as text, those that hold
 * a file made from other files and those that hold a text that grows with every new operation or shape under a
 * bound. No import leads from a new file to such a test, so the command finds them by the walker that they
 * name. These rows hold that it finds them, and that it says which tests it cannot find.
 */
const found = guardRows()
const everyFound = [...found.unit, ...found.server]

describe('the tests that npm run guards runs', () => {
  it.each([
    'src/look/joins.test.ts',
    'src/model/sankey.test.ts',
    'src/layering.test.ts',
    'src/freehand/on.sources.test.ts',
    'src/wordLoop.test.ts',
    // By what is loaded with a file.
    'src/scene/movie/loaded.test.ts',
    // By the walker of the sources.
    'src/ui/lean/firstPaint.test.ts',
    'src/factory/words/reworded.test.ts',
    'src/scene/stage/sheets/GroundPicture.mounted.test.ts',
    // By a top folder read from the root.
    'src/voice/standIns.test.ts',
    'src/remote/health.test.ts',
    'src/model/validate.bundles.test.ts',
    // By a made file.
    'src/api/packPages.test.ts',
    'src/model/kept.test.ts',
    // By a text that grows, held under a bound.
    'src/fromFile/draft/guide.test.ts',
  ])('%s is one of them', (file) => {
    expect(found.unit).toContain(file)
  })

  it('the list of the operations, a text that grows under a bound, is one of those of cli, server and mcp', () => {
    expect(found.server).toContain('mcp/whole.test.ts')
  })

  it.each(['sourcesOf', 'loadedWith'])('every test that imports %s is one of them', (walker) => {
    const all = testFiles()
    const importing = [...all.unit, ...all.server].filter((file) => importsOf(file).some((one) => new RegExp(`\\b${walker}\\b`).test(one.takes)))
    expect(importing).not.toEqual([])
    expect(importing.filter((file) => !everyFound.includes(file))).toEqual([])
  })

  describe('in a checkout with a new test', () => {
    const made: string[] = []
    afterAll(() => {
      for (const folder of made) rmSync(folder, { recursive: true, force: true })
    })

    /** A small checkout of its own: one test in src by each name, with the text given. */
    function checkoutWith(tests: Record<string, string>): string {
      const root = mkdtempSync(join(tmpdir(), 'guard-rows-'))
      made.push(root)
      for (const folder of ['src/pages', 'cli', 'server', 'mcp']) mkdirSync(join(root, folder), { recursive: true })
      for (const [name, text] of Object.entries(tests)) writeFileSync(join(root, 'src/pages', name), text)
      return root
    }

    it('a test that holds a made file is one of them the day it is written, and a test that holds none is not', () => {
      const root = checkoutWith({
        'sum.test.ts': "it('adds', () => expect(1 + 1).toBe(2))\n",
        'page.test.ts': "it('holds the page', () => expect(pageOf('pack')).toMatchFileSnapshot('pack.md'))\n",
      })
      expect(guardRows(root)).toEqual({ unit: ['src/pages/page.test.ts'], server: [] })
    })
  })

  it('the unit tests stand apart from those of cli, server and mcp, which run with their own configuration', () => {
    expect(found.unit.filter((file) => !file.startsWith('src/'))).toEqual([])
    expect(found.server).not.toEqual([])
    expect(found.server.filter((file) => !/^(cli|server|mcp)\//.test(file))).toEqual([])
  })

  it('names the tables that every new command enters, which it cannot find, and the folder whose tests run them', () => {
    expect(NOT_FOUND_HERE.files).toEqual(['src/commands/defs/reasons.test.ts', 'src/commands/agentWays.test.ts'])
    for (const file of NOT_FOUND_HERE.files) {
      expect(existsSync(file), file).toBe(true)
      expect(file.startsWith(`${NOT_FOUND_HERE.folder}/`), file).toBe(true)
      expect(everyFound, file).not.toContain(file)
    }
  })

  it('npm run guards starts the script', () => {
    expect(JSON.parse(readFileSync('package.json', 'utf8')).scripts.guards).toBe('node scripts/guard-rows.mjs')
  })
})
