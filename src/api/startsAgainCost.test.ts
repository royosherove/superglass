import { describe, expect, it } from 'vitest'
import { checkScenario, readFactory } from '../factory/engine/graph'
import { factoryDoc, scenario } from '../factory/engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../factory/engine/testkit'
import type { ScenarioStep } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { itByTheClock } from '../testing/time'
import { applyOps } from './ops'

/**
 * A file whose story is as wide as a document holds, 399 steps of 100 hops that each say "startsAgain": what
 * reading it and the first edit after it cost, by the clock. A busy machine slows a run and never speeds one,
 * so each figure is the quickest of a few runs and each bound is a multiple of the same file without the
 * field, timed beside it: three times and a quarter of a second is the room of a busy machine.
 */
const quickest = (run: () => void, most = 3, spend = 2000): number => {
  let best = Infinity
  const began = performance.now()
  for (let i = 0; i < most && (i === 0 || performance.now() - began < spend); i++) {
    const from = performance.now()
    run()
    best = Math.min(best, performance.now() - from)
  }
  return best
}

const H = 100
const STEPS = 399
const flow = (id: string, from: string, to: string): ConnectorSpec => ({ id, from, to })
const shapes: ShapeSpec[] = [{ id: 'dev', role: 'source', by: 'person' }, { id: 'h', takes: 1, sends: 'all' }, { id: 'z', takes: 1, joins: true }, ...Array.from({ length: H }, (_, i) => ({ id: `x${i}`, takes: 1 }))]
const wires = [flow('a0', 'dev', 'h'), ...Array.from({ length: H }, (_, i) => [flow(`s${i}`, 'h', `x${i}`), flow(`j${i}`, `x${i}`, 'z')]).flat()]
const step = (id: string, edges: string[], field: boolean): ScenarioStep => ({ id, hops: edges.map((edge) => ({ edge })), say: 'Step.', ...(field ? { startsAgain: true as const } : {}) })

const drawing = factoryDoc(shapes, wires)

/** The file: the drawing with one story, written as the app writes a document. The field is in the text, whatever a reader makes of it. */
const file = (edges: string[], field: boolean): string => {
  const doc = structuredClone(drawing)
  const wide = scenario({ id: 's1', name: 'Wide', steps: [step('0', ['a0'], false), ...Array.from({ length: STEPS }, (_, i) => step(`k${i}`, edges, field))] })
  doc.factory = { ...parseDocument(serializeDocument(doc)).doc.factory!, scenarios: [wide] }
  return serializeDocument(doc)
}

describe('a file whose story has 399 steps of 100 hops that say the work starts again', () => {
  const cases: Array<[name: string, edges: string[]]> = [
    ['joins', Array.from({ length: H }, (_, i) => `j${i}`)],
    ['splits from one shape', Array.from({ length: H }, (_, i) => `s${i}`)],
  ]
  for (const [name, edges] of cases) {
    /** The file with the field and the same file without it, each as it is written and as it is read. */
    const files = () => {
      const [text, plain] = [file(edges, true), file(edges, false)]
      return { text, plain, read: parseDocument(text), without: parseDocument(plain).doc }
    }

    it(`${name}: the reader takes the field off every such step`, () => {
      const { text, read, without } = files()
      expect(text.match(/"startsAgain": true/g)).toHaveLength(STEPS)
      const told = read.doc.factory!.scenarios[0]
      expect(told.steps).toHaveLength(STEPS + 1)
      expect(told.steps.filter((one) => one.startsAgain)).toEqual([])
      expect(told.steps.every((one, index) => one.hops.length === (index === 0 ? 1 : H))).toBe(true)
      expect(read.warnings[0]).toBe('Scenario "s1", step "k0": "startsAgain" was ignored: the step travels 100 connectors, and the work starts again on a step that travels one. Make it a step of its own.')
      // What is read is what the file without the field reads as, to the letter.
      expect(serializeDocument(read.doc)).toBe(serializeDocument(without))
    })

    itByTheClock(`${name}: reading the file, the check of the story and the next edit cost what they cost without the field`, () => {
      const { text, plain, read, without } = files()
      const told = read.doc.factory!.scenarios[0]
      const bound = (ms: number): number => 3 * ms + 250
      expect(quickest(() => parseDocument(text))).toBeLessThan(bound(quickest(() => parseDocument(plain))))
      expect(quickest(() => checkScenario(readFactory(read.doc), told))).toBeLessThan(bound(quickest(() => checkScenario(readFactory(without), without.factory!.scenarios[0]))))
      const edit = [{ op: 'addShape', label: 'Extra' }]
      expect(quickest(() => applyOps(read.doc, edit))).toBeLessThan(bound(quickest(() => applyOps(without, edit))))
    })
  }
})
