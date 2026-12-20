import { describe, expect, it } from 'vitest'
import { factoryDoc } from '../factory/engine/testkit'
import { madeToSayWork } from '../model/testing/madeToSayWork'
import type { ArchDocument } from '../model/types'
import { runScenario } from './factory'
import type { RunPart } from './factory'

const SHAPES = 5000
const LAYERS = 2000

/**
 * A drawing as a wide file leaves it: 5,000 shapes that nothing feeds, spread over 2,000 layers, no property of
 * a run stored on any. `quiet`: nothing in it says how work runs; else the same drawing with one kind of work.
 */
function wide(quiet: boolean): ArchDocument {
  const doc = factoryDoc(Array.from({ length: SHAPES }, (_, at) => ({ id: `shape${at}` })), [])
  doc.layers = Array.from({ length: LAYERS }, (_, at) => ({ ...doc.layers[0], id: at === 0 ? doc.groundLayerId : `layer${at}`, name: `Layer ${at}` }))
  Object.values(doc.nodes).forEach((node, at) => {
    node.layerId = doc.layers[at % LAYERS].id
  })
  for (const node of Object.values(doc.nodes)) delete node.factory
  return quiet ? doc : madeToSayWork(doc)
}

const bytes = (answer: unknown): number => JSON.stringify(answer).length

/**
 * What a run costs on a wide drawing in which nothing says how work runs, held by counts: the engine does the
 * work it does for the same drawing once it says work, and the answer is that answer and one sentence.
 */
describe('a run of a wide drawing in which nothing says how work runs', () => {
  it.each([
    [undefined, 'lead'],
    ['load', 'load'],
  ] as const)('asked for the part %s it works out the %s of the same drawing with a kind of work and answers one sentence more', (asked, part: RunPart) => {
    const answer = runScenario(wide(true), asked === undefined ? {} : { part: asked })
    const plain = runScenario(wide(false), { part })
    expect(answer.part).toBe(part)
    expect([answer.stopped, answer.ended, answer.totals]).toEqual([plain.stopped, plain.ended, plain.totals])
    expect(Object.keys(answer.stations)).toHaveLength(SHAPES)
    const sentence = answer.text.split('\n')[0]
    expect(sentence.startsWith('Nothing in this drawing says how work runs')).toBe(true)
    expect(answer.text).toBe(`${sentence}\n${plain.text}`)
    // The sentence and its line break as the data writes them, without the two marks around a string.
    expect(bytes(answer) - bytes(plain)).toBe(bytes(`${sentence}\n`) - 2)
  })

  it('answers under a megabyte, a row for each shape, whichever part is asked', () => {
    for (const part of [undefined, 'lead', 'load'] as const) expect(bytes(runScenario(wide(true), part === undefined ? {} : { part })), String(part)).toBeLessThan(1_000_000)
  })
})
