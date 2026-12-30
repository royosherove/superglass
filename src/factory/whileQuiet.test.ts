import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { madeToSayWork } from '../model/testing/madeToSayWork'
import type { ArchDocument } from '../model/types'
import { sourcesOf } from '../testing/imports'
import { withoutComments } from '../testing/quotedTexts'
import { aboutRunning, explainsOffer, noLoadByAction, noLoadInPicture, notReadAsFactory, partWhileMarked, quietLine, quietMeans, quietOpening, saysNumbersUnderName, setsNumberOfLine, whileQuiet } from './whileQuiet'

/** One plain box: nothing in it says how work runs. The same with a kind of work of its own says it. */
function plainBox(): ArchDocument {
  const doc = createDocument('One box')
  doc.nodes.a = createNode({ id: 'a', layerId: doc.groundLayerId, label: 'A' })
  return doc
}
const QUIET = plainBox()
const SAYS_WORK = madeToSayWork(plainBox())

describe('whether a shape says the line of its numbers under its name', () => {
  it('is so for every shape of a drawing that says how work runs, whether or not a number of the line was set on it', () => {
    expect(saysNumbersUnderName(SAYS_WORK, false)).toBe(true)
    expect(saysNumbersUnderName(SAYS_WORK, true)).toBe(true)
  })

  it('is so on a drawing in which nothing says it only where a number of the line was set on the shape', () => {
    expect(saysNumbersUnderName(QUIET, true)).toBe(true)
    expect(saysNumbersUnderName(QUIET, false)).toBe(false)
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
    expect(partWhileMarked(QUIET, undefined)).toEqual({
      part: 'lead',
      says: 'Nothing in this drawing says how work runs, so this is the scenario\'s first piece of work alone: a load is worked out only where "part": "load" asks for it.',
    })
    expect(partWhileMarked(QUIET, null)).toEqual(partWhileMarked(QUIET, undefined))
  })

  it('a load asked by name is worked out, in one sentence that says it rests on the usual numbers', () => {
    expect(partWhileMarked(QUIET, 'load')).toEqual({
      part: 'load',
      says: 'Nothing in this drawing says how work runs: this load rests on the usual numbers of each kind of shape, which nobody set.',
    })
  })

  it('the lead asked by name, and every part of a drawing that says how work runs, go on with no sentence', () => {
    expect(partWhileMarked(QUIET, 'lead')).toBeNull()
    for (const asked of ['lead', 'load', undefined] as const) expect(partWhileMarked(SAYS_WORK, asked), String(asked)).toBeNull()
  })

  it('no sentence of a part names a kind of drawing or an operation that would turn one', () => {
    const said = [partWhileMarked(QUIET, undefined)!.says, partWhileMarked(QUIET, 'load')!.says, noLoadByAction(QUIET), noLoadInPicture(QUIET)]
    for (const sentence of said) expect(sentence, sentence).not.toMatch(NAMES_A_KIND)
    for (const sentence of said) expect(sentence.startsWith('Nothing in this drawing says how work runs'), sentence).toBe(true)
  })

  it('a door that refuses a load says what that door does, and neither says what the stage of a person shows', () => {
    expect(noLoadByAction(QUIET)).toBe(
      'Nothing in this drawing says how work runs, so an action sets no "part": "load" on its stage: leave "part" out (the views Simulate and Bottleneck work the load out as they open), or ask a run for "part": "load", which works it out.',
    )
    expect(noLoadInPicture(QUIET)).toBe(
      'Nothing in this drawing says how work runs, so a picture of it shows no load: leave "part" out for the scenario\'s first piece of work, or ask a run for "part": "load", which works it out.',
    )
    for (const sentence of [noLoadByAction(QUIET), noLoadInPicture(QUIET)]) expect(sentence, sentence).not.toContain('no load is shown on its stage')
  })
})

describe('a drawing that says that it only explains', () => {
  const EXPLAINS = { ...SAYS_WORK, settings: { ...SAYS_WORK.settings, explains: true as const } }

  it('is quiet whatever its shapes are, and every sentence about it begins with what it says of itself', () => {
    expect(whileQuiet(EXPLAINS, [{ code: 'noSource', at: { node: 'a' } }, { code: 'stepCannotHappen', at: { node: 'a' } }]).said.map(({ code }) => code)).toEqual(['stepCannotHappen'])
    const said = [quietMeans(EXPLAINS), quietLine(EXPLAINS), quietOpening(EXPLAINS, 13), partWhileMarked(EXPLAINS, undefined)!.says, partWhileMarked(EXPLAINS, 'load')!.says, noLoadByAction(EXPLAINS), noLoadInPicture(EXPLAINS)]
    for (const sentence of said) {
      expect(sentence.startsWith('This drawing explains and does not run'), sentence).toBe(true)
      expect(sentence, sentence).not.toContain('says how work runs')
      expect(sentence, sentence).not.toContain('addShape')
    }
    expect(quietLine(EXPLAINS)).toContain('{ "op": "setSettings", "explains": false }')
    expect(notReadAsFactory(quietLine(EXPLAINS), 'superglass factory loaves')).toBe('Not read as a factory: it explains and does not run (superglass factory loaves).')
    expect(notReadAsFactory(quietLine(QUIET), 'superglass factory loaves')).toBe('Not read as a factory: nothing in it says how work runs (superglass factory loaves).')
  })

  it('is offered once where three or more findings are about running the drawing, and one about a scenario or a story is none of them', () => {
    const about = (count: number) => Array.from({ length: count }, (_, index) => ({ code: 'unreached' as const, at: { node: `n${index}` } }))
    const others = [{ code: 'stepCannotHappen' as const, at: { node: 'a' } }, { code: 'unreached' as const, at: { scenario: 's', step: 'st1' } }]
    expect(explainsOffer([...about(2), ...others])).toBeNull()
    expect(explainsOffer([...about(3), ...others])).toBe('3 of these are about running the drawing. If it only explains and nobody runs it, say so once: { "op": "setSettings", "explains": true }. A story still plays.')
  })
})

describe('the mark of a drawing that is not meant to run', () => {
  it('is a property that no source of the app, the command line, the server or the tools reads', () => {
    const root = fileURLToPath(new URL('../..', import.meta.url))
    const reads = /\bfactory\??\.picture\b/
    const sources = ['src', 'cli', 'server', 'mcp'].flatMap(sourcesOf).filter((file) => !file.includes('/testing/'))
    expect(sources.length).toBeGreaterThan(1000)
    expect(sources.filter((file) => reads.test(withoutComments(file, readFileSync(`${root}/${file}`, 'utf8'))))).toEqual([])
  })
})

describe('which findings are about running the drawing', () => {
  it('is asked of the code: one about a story or about something broken in the drawing is not, and one about a scenario never is', () => {
    const sighted = [
      { code: 'noSource', at: { node: 'a' } },
      { code: 'stepCannotHappen', at: { node: 'a' } },
      { code: 'namesNothing', at: { edge: 'gone' } },
      { code: 'noSource', at: { scenario: 'night-shift' } },
    ] as const
    expect(aboutRunning(SAYS_WORK, sighted)).toEqual([sighted[0]])
  })

  it('is the same on a drawing in which nothing says how work runs: the table answers, not the drawing', () => {
    expect(aboutRunning(QUIET, [{ code: 'unreached', at: { node: 'a' } }] as const)).toHaveLength(1)
  })
})
