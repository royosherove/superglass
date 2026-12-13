import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { DEFAULT_FACTORY_DOC } from '../model/factory'
import type { ArchDocument } from '../model/types'
import { sourcesOf } from '../testing/imports'
import { withoutComments } from '../testing/quotedTexts'
import { NO_RUN_WHILE_MARKED, notDoneWhileMarked, partWhileMarked, playStartsNoRun, runHasNoPlace, saysNumbersUnderName, setsNumberOfLine } from './picture'

const MARKED: Pick<ArchDocument, 'factory'> = { factory: { ...DEFAULT_FACTORY_DOC, picture: true } }
const RUNS: Pick<ArchDocument, 'factory'> = { factory: { ...DEFAULT_FACTORY_DOC } }

describe('whether a press of Play would start the first run of a picture', () => {
  it('is so on a marked drawing with no run on the stage, in a view that waits for the first press of Play', () => {
    expect(playStartsNoRun(MARKED, false, true)).toBe(true)
  })

  it('is not so once a run stands on the stage', () => {
    expect(playStartsNoRun(MARKED, true, true)).toBe(false)
  })

  it('is not so in a view that shows a run as it opens', () => {
    expect(playStartsNoRun(MARKED, false, false)).toBe(false)
  })

  it('is never so on a drawing that is not marked, or that has no AI factory part', () => {
    expect([playStartsNoRun(RUNS, false, true), playStartsNoRun({}, false, true)]).toEqual([false, false])
  })
})

describe('whether a run has no place on the stage', () => {
  it('is so on a marked drawing in a view that waits for the first press of Play, whether or not a run stands', () => {
    expect(runHasNoPlace(MARKED, true)).toBe(true)
  })

  it('is not so in a view that shows a run as it opens', () => {
    expect(runHasNoPlace(MARKED, false)).toBe(false)
  })

  it('is never so on a drawing that is not marked, or that has no AI factory part', () => {
    expect([runHasNoPlace(RUNS, true), runHasNoPlace({}, true)]).toEqual([false, false])
  })
})

describe('whether a shape says the line of its numbers under its name', () => {
  it('is so for every shape of a drawing that is not marked, or that has no AI factory part, whether or not a number of the line was set on it', () => {
    for (const doc of [RUNS, {}]) {
      expect(saysNumbersUnderName(doc, false)).toBe(true)
      expect(saysNumbersUnderName(doc, true)).toBe(true)
    }
  })

  it('is so on a marked drawing only where a number of the line was set on the shape', () => {
    expect(saysNumbersUnderName(MARKED, true)).toBe(true)
    expect(saysNumbersUnderName(MARKED, false)).toBe(false)
  })
})

describe('whether a number of the line under a shape was set on the shape', () => {
  it('is so where the shape stores one of the numbers that the line prints', () => {
    expect(setsNumberOfLine({ takes: 300 }, ['workers', 'takes'])).toBe(true)
  })

  it('is not so where the shape stores nothing, or only numbers that the line does not print', () => {
    expect(setsNumberOfLine(undefined, ['workers', 'takes'])).toBe(false)
    expect(setsNumberOfLine({ cost: 2 }, ['workers', 'takes'])).toBe(false)
    expect(setsNumberOfLine({ takes: 300 }, [])).toBe(false)
  })
})

describe('what a run is answered where no part is asked of a marked drawing', () => {
  it('says the mark, that no run is worked out and no time or cost is said, how the lead is asked for and how the mark is taken off', () => {
    expect(NO_RUN_WHILE_MARKED).toBe(
      'This drawing is marked as not meant to run as a factory, so no run is worked out and no time or cost is said. For the scenario\'s first piece of work alone: "part": "lead". To run it as a factory: { "op": "setFactory", "picture": false }.',
    )
  })

  it('is followed by one sentence where a keep, a moment or both were asked and not done, and by nothing where neither was', () => {
    expect(notDoneWhileMarked(true, false)).toBe('Nothing was kept: no run was worked out.')
    expect(notDoneWhileMarked(false, true)).toBe('No moment is told: no run was worked out.')
    expect(notDoneWhileMarked(true, true)).toBe('Nothing was kept and no moment is told: no run was worked out.')
    expect(notDoneWhileMarked(false, false)).toBe('')
  })

  it('ends as the refusal of a load ends', () => {
    const refused = partWhileMarked(MARKED as ArchDocument, 'load')
    const ending = NO_RUN_WHILE_MARKED.slice(NO_RUN_WHILE_MARKED.indexOf('For the scenario'))
    expect(refused).toEqual({ refused: `This drawing is marked as not meant to run as a factory, so no load is worked out for it. ${ending}` })
  })
})

describe('the mark of a drawing that is not meant to run', () => {
  it('is asked of one function: no other source of the app, the command line, the server or the tools reads the property by itself', () => {
    const root = fileURLToPath(new URL('../..', import.meta.url))
    const reads = /\bfactory\??\.picture\b/
    const sources = ['src', 'cli', 'server', 'mcp'].flatMap(sourcesOf).filter((file) => !file.includes('/testing/'))
    expect(sources.length).toBeGreaterThan(1000)
    expect(sources.filter((file) => reads.test(withoutComments(file, readFileSync(`${root}/${file}`, 'utf8'))))).toEqual(['src/model/notMeantToRun.ts'])
  })
})
