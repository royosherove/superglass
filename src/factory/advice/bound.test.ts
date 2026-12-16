import { describe, expect, it } from 'vitest'
import { factoryOf } from '../../model/factory'
import { ENGINE_LIMITS, readFactory } from '../engine'
import { factoryDoc, scenario } from '../engine/testkit'
import type { ShapeSpec } from '../engine/testkit'
import { adviseFactory } from './advice'

const doors = (count: number, inside: string): ShapeSpec[] => Array.from({ length: count }, (_, at) => ({ id: `door${at}`, inside }))
const shapes = (count: number): ShapeSpec[] => Array.from({ length: count }, (_, at) => ({ id: `in${at}` }))

describe('a drawing too large to run', () => {
  const opening = 300
  const doc = factoryDoc([...doors(opening, 'in'), { id: 'beside' }], [], { in: { shapes: shapes(Math.ceil(ENGINE_LIMITS.placed / opening)), connectors: [] } })
  const story = scenario({ steps: [{ id: 'gone', hops: [{ edge: 'nothing' }], say: '' }] })

  it('has the one finding under "Will not run", in the engine sentence, and no other of the drawing, of a story or of a rule', () => {
    const graph = readFactory(doc)
    const findings = adviseFactory(doc, graph, story)
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ level: 'error', code: 'tooMuchInside', title: 'Too much inside', at: { node: 'door0' }, say: graph.problems[0].say, fixes: [], intendedAt: null })
  })

  it('keeps that finding while it is marked as not meant to run as a factory', () => {
    const marked = structuredClone(doc)
    marked.factory = { ...factoryOf(marked), picture: true }
    expect(adviseFactory(marked, readFactory(marked), story).map((finding) => finding.code)).toEqual(['tooMuchInside'])
  })
})
