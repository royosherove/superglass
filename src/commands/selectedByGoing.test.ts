// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { selectFromKeyboard, selectWhereTheyStand } from './context'
import { registerAllCommands } from './defs'
import { resetApp, select, ui } from './defs/testkit'
import { holdSelection, releaseSelection } from './hold'
import { runCommand } from './registry'
import { selectedByGoing } from './selectedByGoing'

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

const byGoing = () => selectedByGoing(ui().selection)

beforeAll(() => registerAllCommands())
beforeEach(() => {
  releaseSelection()
  resetApp()
})

describe('whether what is selected was selected by a going', () => {
  it('is not so while nothing is selected, before any going and after one whose selection was cleared', () => {
    expect(byGoing()).toBe(false)
    selectWhereTheyStand(['a'])
    ui().clearSelection()
    expect(byGoing()).toBe(false)
    selectWhereTheyStand([])
    expect(byGoing()).toBe(false)
  })

  it('is so after a going to a shape or to a connector, with the view following or not', () => {
    selectWhereTheyStand(['a'])
    expect(byGoing()).toBe(true)
    selectFromKeyboard([], ['ab'])
    expect(byGoing()).toBe(true)
  })

  it('ends when the selection is made anew by anything that is no going, though it is the same shape', () => {
    selectWhereTheyStand(['a'])
    select(['a'])
    expect(byGoing()).toBe(false)
    selectWhereTheyStand(['b'])
    select(['c'], [])
    expect(byGoing()).toBe(false)
  })

  it('is so after a going to the shape that is selected already', () => {
    select(['a'])
    expect(byGoing()).toBe(false)
    selectWhereTheyStand(['a'])
    expect(byGoing()).toBe(true)
  })

  it('is so of the whole selection when a going adds its shape to what the keyboard holds', () => {
    select(['a'])
    holdSelection()
    selectWhereTheyStand(['c'])
    expect(ui().selection.nodeIds).toEqual(['a', 'c'])
    expect(byGoing()).toBe(true)
  })

  it('is so after the key that selects the next shape, and after it walked from a connector to the next', () => {
    runCommand('select.next')
    expect(ui().selection.nodeIds).toHaveLength(1)
    expect(byGoing()).toBe(true)
    select([], ['ab'])
    runCommand('select.next')
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['bc'] })
    expect(byGoing()).toBe(true)
  })
})
