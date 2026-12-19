import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { DEFAULT_FACTORY_DOC } from '../model/factory'
import type { ArchDocument } from '../model/types'
import { sourcesOf } from '../testing/imports'
import { withoutComments } from '../testing/quotedTexts'
import { NO_LOAD_SHOWN, partWhileMarked, playStartsNoRun, runHasNoPlace, saysNumbersUnderName, setsNumberOfLine } from './picture'

const MARKED: Pick<ArchDocument, 'factory'> = { factory: { ...DEFAULT_FACTORY_DOC, picture: true } }
const RUNS: Pick<ArchDocument, 'factory'> = { factory: { ...DEFAULT_FACTORY_DOC } }

/** Every drawing, stage and view that the two questions of a run are asked of: with the mark, without it and with no AI factory part. */
const ASKED = [MARKED, RUNS, {}].flatMap((doc) => [true, false].flatMap((runOnStage) => [true, false].map((viewWaitsForPlay) => ({ doc, runOnStage, viewWaitsForPlay }))))

describe('whether a press of Play would start no run', () => {
  it('is never so: with the mark or without it, with a run on the stage or none, in every view', () => {
    expect(ASKED.filter(({ doc, runOnStage, viewWaitsForPlay }) => playStartsNoRun(doc, runOnStage, viewWaitsForPlay))).toEqual([])
  })
})

describe('whether a run has no place on the stage', () => {
  it('is never so: with the mark or without it, in every view', () => {
    expect(ASKED.filter(({ doc, viewWaitsForPlay }) => runHasNoPlace(doc, viewWaitsForPlay))).toEqual([])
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

describe('which part of a scenario is worked out where nothing in the drawing says how work runs', () => {
  /** Words that name a kind of drawing or the operation of the mark; "a picture of it" is an image of the stage. */
  const NAMES_A_KIND = /marked|not meant to run|setFactory|"picture"|is a picture|picture, not/

  it('with no part asked the lead is taken, in one sentence that says how a load is asked', () => {
    expect(partWhileMarked(MARKED as ArchDocument, undefined)).toEqual({
      part: 'lead',
      says: 'Nothing in this drawing says how work runs, so this is the scenario\'s first piece of work alone: a load is worked out only where "part": "load" asks for it.',
    })
    expect(partWhileMarked(MARKED as ArchDocument, null)).toEqual(partWhileMarked(MARKED as ArchDocument, undefined))
  })

  it('a load asked by name is worked out, in one sentence that says it rests on the usual numbers', () => {
    expect(partWhileMarked(MARKED as ArchDocument, 'load')).toEqual({
      part: 'load',
      says: 'Nothing in this drawing says how work runs: this load rests on the usual numbers of each kind of shape, which nobody set.',
    })
  })

  it('the lead asked by name, and every part of a drawing that says how work runs, go on with no sentence', () => {
    expect(partWhileMarked(MARKED as ArchDocument, 'lead')).toBeNull()
    for (const asked of ['lead', 'load', undefined] as const) expect(partWhileMarked({ factory: {} } as ArchDocument, asked), String(asked)).toBeNull()
  })

  it('no sentence of a part names a kind of drawing or an operation that would turn one', () => {
    const said = [partWhileMarked(MARKED as ArchDocument, undefined)!.says, partWhileMarked(MARKED as ArchDocument, 'load')!.says, NO_LOAD_SHOWN]
    for (const sentence of said) expect(sentence, sentence).not.toMatch(NAMES_A_KIND)
    for (const sentence of said) expect(sentence.startsWith('Nothing in this drawing says how work runs'), sentence).toBe(true)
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
