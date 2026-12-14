// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { commandUnavailable } from '../../commands/meta'
import { paletteRows } from '../../commands/palette/model'
import { allCommands, getCommand, isEnabled, runCommand } from '../../commands/registry'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { WHAT_IS_OPEN } from './commands'
import { closeCard, useOpenCard } from './open'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/*
 * "What is this shape?", on the commands' small document: a (a box), b and c in a row, joined a to b and b to
 * c. What the card that opens shows is WhatIsCard.open.test.tsx's.
 */

const enabled = () => isEnabled(getCommand(WHAT_IS_OPEN)!)
const opened = () => useOpenCard.getState().item
const found = (query: string) => paletteRows(allCommands(), query).flatMap((row) => (row.type === 'command' ? [row.command.title] : []))

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
  closeCard()
})

describe('"What is this shape?" in the list of commands', () => {
  it('is found by the words a person would type, among the first three rows', () => {
    select(['a'])
    for (const query of ['what is', 'explanation card', 'read more', 'preview', 'about this shape']) expect(found(query).slice(0, 3), query).toContain('What is this shape?')
  })

  it('opens the card of the one selected shape', () => {
    select(['a'])
    expect(enabled()).toBe(true)

    runCommand(WHAT_IS_OPEN)

    expect(opened()).toEqual({ node: 'a' })
  })

  it('waits for one shape to be selected, and says so with none and with two', () => {
    expect(enabled()).toBe(false)
    expect(commandUnavailable(WHAT_IS_OPEN)).toBe('Select one shape first')

    select(['a', 'b'])
    expect(enabled()).toBe(false)
    expect(commandUnavailable(WHAT_IS_OPEN)).toBe('Select one shape first')

    runCommand(WHAT_IS_OPEN)
    expect(opened()).toBeNull()
  })

  it('in Basic opens the card of a plain shape, and says that a text has nothing to say: it has no card', () => {
    useUI.setState({ appMode: 'basic' })
    select(['a'])
    expect(enabled()).toBe(true)

    useDoc.setState(({ doc }) => ({ doc: { ...doc, nodes: { ...doc.nodes, a: { ...doc.nodes.a, kind: 'text' } } } }))
    expect(enabled()).toBe(false)
    expect(commandUnavailable(WHAT_IS_OPEN)).toBe('This shape has nothing to say')
  })

  it('in Basic opens the card of a connector that shows an explanation, and says that one that shows none has nothing to say', () => {
    useUI.setState({ appMode: 'basic' })
    select([], ['ab'])
    expect(enabled()).toBe(false)
    expect(commandUnavailable(WHAT_IS_OPEN)).toBe('This connector has nothing to say')

    useDoc.getState().explain([], ['ab'], { id: 'x_1', blocks: [{ block: 'text', runs: [{ text: 'Hands the change over.' }] }] })
    expect(enabled()).toBe(true)
    runCommand(WHAT_IS_OPEN)

    expect(opened()).toEqual({ connector: 'ab' })
  })

  it('in Basic opens the card of a shape that is a named product', () => {
    useUI.setState({ appMode: 'basic' })
    useDoc.setState(({ doc }) => ({ doc: { ...doc, nodes: { ...doc.nodes, a: { ...doc.nodes.a, concept: 'openclaw' } } } }))
    select(['a'])

    expect(enabled()).toBe(true)
    runCommand(WHAT_IS_OPEN)

    expect(opened()).toEqual({ node: 'a' })
  })

  it('opens the card of a shape of Basic that shows an explanation', () => {
    useUI.setState({ appMode: 'basic' })
    useDoc.getState().explain(['a'], [], { id: 'x_1', blocks: [{ block: 'text', runs: [{ text: 'Sends the request.' }] }] })
    select(['a'])

    expect(enabled()).toBe(true)
  })
})
