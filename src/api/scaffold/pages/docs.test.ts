import { describe, expect, it, vi } from 'vitest'
import { createNode } from '../../../model/defaults'
import { phasesOf } from '../../../model/phases'
import { scaffoldOf } from '../index'
import { example, textOf } from '../testkit'

/** The engine's run, counted: the starter is made without it. What reads the drawing (the graph, the told story) stays as it is. */
const ran = vi.hoisted(() => ({ times: 0 }))
vi.mock('../../../factory/engine/simulate', async (original) => {
  const real = await original<typeof import('../../../factory/engine/simulate')>()
  return {
    ...real,
    simulate: (...args: Parameters<typeof real.simulate>) => {
      ran.times += 1
      return real.simulate(...args)
    },
  }
})

describe('the design told as text under docs', () => {
  it.each(['ai-software-factory', 'agent-platform-2027'])('is made of %s with no run of the engine', (id) => {
    ran.times = 0
    const scaffold = scaffoldOf(example(id))
    expect(textOf(scaffold, 'docs/design.md')).toMatch(/^## /)
    expect(ran.times).toBe(0)
  })

  it('is made of a drawing with phases, whole and as of each phase, with no run: the three sections say nothing the roadmap works out', () => {
    ran.times = 0
    const doc = example('ticket-in-three-phases')
    for (const told of [{}, ...phasesOf(doc).map((phase) => ({ phase: phase.id }))]) expect(textOf(scaffoldOf(doc, told), 'docs/design.md')).toMatch(/^## /)
    expect(ran.times).toBe(0)
  })

  it('tells the drawing at a glance, its layers and its diagrams inside, and nothing of a day or of what a simulation says', () => {
    const design = textOf(scaffoldOf(example()), 'docs/design.md')
    const titles = [...design.matchAll(/^## (.*)$/gm)].map(([, title]) => title)
    expect([titles[0], titles[titles.length - 1]]).toEqual(['The factory at a glance', 'Diagrams inside'])
    expect(titles.slice(1, -1)).toEqual(['"People and channels"', '"Agents"', '"Models and context"', '"Delivery"'])
    expect(design).not.toMatch(/20\d\d|Made on|keeps up|To fix/)
  })

  it('names an account zone with the id of its account after its name, as the design document does', () => {
    const doc = example()
    doc.nodes.zone = { ...createNode({ id: 'zone', concept: 'aws-account', layerId: doc.layers[0].id, label: 'Payments' }), accountId: 'acct-prod-0042' }
    expect(textOf(scaffoldOf(doc), 'docs/design.md')).toContain('"Payments" (account id acct-prod-0042)')
  })
})
