import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { NOT_FOUND_HERE, guardRows, testFiles } from '../../scripts/guard-rows.mjs'
import { importsOf } from './imports'

/**
 * `npm run guards` runs the tests that read the source files of the whole repository as text. No import leads
 * from a new file to such a test, so the command finds them by the walker that they name. These rows hold that
 * it finds them, and that it says which tests it cannot find.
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
  ])('%s is one of them', (file) => {
    expect(found.unit).toContain(file)
  })

  it.each(['sourcesOf', 'loadedWith'])('every test that imports %s is one of them', (walker) => {
    const all = testFiles()
    const importing = [...all.unit, ...all.server].filter((file) => importsOf(file).some((one) => new RegExp(`\\b${walker}\\b`).test(one.takes)))
    expect(importing).not.toEqual([])
    expect(importing.filter((file) => !everyFound.includes(file))).toEqual([])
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
