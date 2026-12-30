import { beforeEach, describe, expect, it } from 'vitest'
import { bakery } from '../api/testing/bakeryOfParts'
import { resolveEdgeFactory } from '../model/factory'
import { useDoc } from './docStore'
import { useUI } from './uiStore'

/** What the connectors at a figure become where a hand says what the figure is, by each door of the page. */

const store = () => useDoc.getState()
const roles = () => Object.values(store().doc.edges).map((edge) => resolveEdgeFactory(store().doc, edge).role)
const ALL = ['oven', 'counter', 'van']

beforeEach(() => {
  useUI.setState({ appMode: 'factory' })
  store().setDocument(bakery())
})

describe('the connectors at figures that take part in a run from now on', () => {
  it.each([
    ['said to be a concept', () => store().sayWhatItIs(ALL, 'service')],
    ['changed to another shape', () => store().becomeShape(ALL, { concept: 'service' })],
    ['given a role', () => store().updateNodes(ALL, { factory: { role: 'work' } })],
  ])('carry work and look it where the figures are %s, in one step', (_how, act) => {
    const before = store().doc
    const steps = store().past.length
    act()
    expect(roles()).toEqual(['flow', 'flow', 'flow'])
    expect(Object.values(store().doc.edges).map((edge) => edge.style.dash)).toEqual(['solid', 'solid', 'solid'])
    expect(store().past.length).toBe(steps + 1)
    store().undo()
    expect(store().doc.edges).toEqual(before.edges)
  })

  it('keep the dots that a hand chose', () => {
    store().updateEdge('bake', { style: { dash: 'dashed' } })
    store().updateEdge('bake', { style: { dash: 'dotted' } })
    const { bake } = store().doc.edges
    store().sayWhatItIs(ALL, 'service')
    expect(store().doc.edges.bake).toEqual(bake)
    expect(roles()).toEqual(['link', 'flow', 'flow'])
  })

  it('stay as they are in Basic', () => {
    useUI.setState({ appMode: 'basic' })
    const { edges } = store().doc
    store().sayWhatItIs(ALL, 'service')
    expect(store().doc.edges).toEqual(edges)
  })
})
