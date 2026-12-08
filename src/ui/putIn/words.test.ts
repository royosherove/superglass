import { describe, expect, it } from 'vitest'
import { createNode } from '../../model/defaults'
import type { PutInPlan } from '../../model/putIn'
import type { NodeItem } from '../../model/types'
import { headOf, hereGrows, hereLabel, saysBudget, saysPut, whyStands } from './words'

const BOX = { minX: 0, maxX: 1, minZ: 0, maxZ: 1 }
const shape = (id: string, label: string, concept = 'agent'): NodeItem => createNode({ id, concept, label, layerId: 'layer' })

const agent = shape('agent', 'Agent')
const tool = shape('tool', 'Tools', 'mcp-server')
const memory = shape('memory', 'Memory', 'long-term-memory')
const stage = shape('stage', 'Stage', 'factory-stage')
const runtime = shape('runtime', 'Lead agent runtime', 'agent-runtime')
const tenant = shape('tenant', 'Acme', 'tenant')
const nodes = Object.fromEntries([agent, tool, memory, stage, runtime, tenant].map((node) => [node.id, node]))

const made = (more: Partial<PutInPlan> = {}): PutInPlan => ({ made: { concept: 'factory-stage', box: BOX }, into: null, grown: [], alsoInside: [], crossed: [], ...more })
const into = (more: Partial<PutInPlan> = {}): PutInPlan => ({ made: null, into: { id: 'runtime', was: BOX, box: BOX }, grown: [], alsoInside: [], crossed: [], ...more })
const moved = (id: string) => ({ id, was: BOX, box: BOX })

describe('the one message after a pick', () => {
  it('says what was put in the new zone and that it stays on this drawing: one shape by its name, several by their count', () => {
    expect(saysPut(made(), { shapes: [agent], zone: stage, nodes })).toBe('Put “Agent” in a new “Stage”. It stays on this drawing.')
    expect(saysPut(made(), { shapes: [agent, tool, memory], zone: stage, nodes })).toBe('Put 3 shapes in a new “Stage”. They stay on this drawing.')
  })

  it('says of a zone that is here that it grew to take the shape, or the shapes', () => {
    expect(saysPut(into(), { shapes: [tool], zone: runtime, nodes })).toBe('Put “Tools” in “Lead agent runtime”: the zone grew to take it.')
    expect(saysPut(into(), { shapes: [tool, memory], zone: runtime, nodes })).toBe('Put 2 shapes in “Lead agent runtime”: the zone grew to take them.')
  })

  it('adds every other thing the pick changed, each in a sentence of its own, in one order', () => {
    const plan = made({ alsoInside: ['memory'], grown: [moved('runtime'), moved('tenant')], crossed: ['tenant'] })
    expect(saysPut(plan, { shapes: [agent], zone: stage, nodes })).toBe(
      'Put “Agent” in a new “Stage”. It stays on this drawing. “Memory” stands in it too. “Lead agent runtime” and “Acme” grew to hold it. It crosses “Acme”.',
    )
    expect(saysPut(into({ alsoInside: ['memory', 'agent'], grown: [moved('tenant')] }), { shapes: [tool], zone: runtime, nodes })).toBe(
      'Put “Tools” in “Lead agent runtime”: the zone grew to take it. 2 more shapes stand in it too. “Acme” grew to hold it.',
    )
  })
})

describe('the menu’s words', () => {
  it('heads the menu by what is selected', () => {
    expect(headOf([agent])).toBe('Put “Agent” in…')
    expect(headOf([agent, tool])).toBe('Put 2 shapes in…')
  })

  it('says of a zone that is here where it stands and what a pick does, for one shape and for several', () => {
    expect([hereLabel(runtime, 1), hereGrows(1)]).toEqual(['“Lead agent runtime”, here beside it', 'The zone grows to take it'])
    expect([hereLabel(runtime, 2), hereGrows(2)]).toEqual(['“Lead agent runtime”, here beside them', 'The zone grows to take them'])
  })

  it('says why a kind is greyed in the words of the menu of what goes with a shape, and for several shapes in the plural', () => {
    expect(whyStands(runtime, 1)).toBe('It stands in “Lead agent runtime” already')
    expect(whyStands(runtime, 3)).toBe('They stand in “Lead agent runtime” already')
  })
})

describe('what a pick changed of a budget', () => {
  it('says which zone a budget now limits and no other, and that a budget limits more than it did', () => {
    expect(saysBudget({ holder: 'Budget', onlyIn: 'Stage' })).toBe('“Budget” now limits only what stands in “Stage”.')
    expect(saysBudget({ holder: 'Budget', onlyIn: null })).toBe('“Budget” now limits what stands in it.')
  })
})
