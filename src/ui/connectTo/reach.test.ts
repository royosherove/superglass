// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reachableNodes } from '../../commands/context'
import { doc, resetApp } from '../../commands/defs/testkit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { shapesOutOfReach } from './reach'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * The shapes the keyboard cannot reach and why, on the commands' small document: Client, Route and Store on the
 * layer Base, Cache on the layer Mid above it.
 */

/** What the row of each shape out of reach says, by the shape's id. */
const rows = () => Object.fromEntries([...shapesOutOfReach(doc())].map(([id, barred]) => [id, barred.row]))

beforeEach(() => {
  resetApp()
})

describe('the shapes the keyboard cannot reach', () => {
  it('are none where every layer can be worked on', () => {
    expect(rows()).toEqual({})
  })

  it.each([
    ['hidden', () => useDoc.getState().updateLayer('mid', { visible: false }), 'On a hidden layer'],
    ['locked', () => useDoc.getState().updateLayer('mid', { locked: true }), 'On a locked layer'],
    ['dimmed, while another layer is kept bright', () => useUI.setState({ focusLayerIds: ['base'] }), 'On a dimmed layer'],
    ['faded by the zoom', () => useUI.setState({ ghostLayerIds: ['mid'] }), 'On a layer the zoom has faded'],
  ])('are those of a layer that is %s, and say so', (_, make, row) => {
    make()
    expect(rows()).toEqual({ m: row })
  })

  it('are those that "show only" left out, which are not showing', () => {
    useUI.getState().showOnly(['a', 'm'])
    expect(rows()).toEqual({ b: 'Not showing now', c: 'Not showing now' })
  })

  it.each([
    ['locked', () => useDoc.getState().updateLayer('mid', { locked: true })],
    ['dimmed', () => useUI.setState({ focusLayerIds: ['base'] })],
    ['faded by the zoom', () => useUI.setState({ ghostLayerIds: ['mid'] })],
  ])('say that a shape is not showing before they say that its layer is %s: what “show only” left out is not brought by that layer', (_, make) => {
    make()
    useUI.getState().showOnly(['a', 'b', 'c'])
    expect(rows()).toEqual({ m: 'Not showing now' })
  })

  it('say that the layer is hidden before anything else: to show the layer is the first step', () => {
    useDoc.getState().updateLayer('mid', { visible: false, locked: true })
    useUI.getState().showOnly(['a', 'b', 'c'])
    expect(rows()).toEqual({ m: 'On a hidden layer' })
  })

  it('name the layer in their sentence', () => {
    useDoc.getState().updateLayer('mid', { visible: false })
    expect(shapesOutOfReach(doc()).get('m')?.why).toBe('Cache is on the hidden layer “Mid”')
  })

  it('are every shape that Tab does not reach, and no other', () => {
    useDoc.getState().updateLayer('mid', { locked: true })
    useUI.getState().showOnly(['a', 'm'])
    const reached = reachableNodes().map((node) => node.id)
    expect([...shapesOutOfReach(doc()).keys(), ...reached].sort()).toEqual(Object.keys(doc().nodes).sort())
    expect(reached).toEqual(['a'])
  })
})
