// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { registerCommands, unregisterCommands } from '../commands/registry'
import { createDocument, createNode } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { carryOut, carryOutOne, fieldInHand } from './acts'

/*
 * How the engine carries a task's keys out: through the app's own doors. A command by the registry, shapes by
 * the interface's store, text into the field that has the keyboard, a plain key to whatever has the keyboard.
 */

const wait = async (holds: () => boolean): Promise<boolean> => holds()
const ids = (labels: string[]) => labels.map((label) => Object.values(useDoc.getState().doc.nodes).find((node) => node.label === label)!.id)

beforeEach(() => {
  const doc = createDocument('Practice: acts')
  for (const [i, label] of ['Order', 'Pack', 'Ship'].entries()) {
    const node = createNode({ layerId: doc.groundLayerId, kind: 'roundedBox', label, x: i * 240, z: 0 })
    doc.nodes[node.id] = node
  }
  useDoc.setState({ doc, past: [], future: [] })
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, editing: null, dialog: null })
})

afterEach(() => {
  document.body.replaceChildren()
})

describe('one act', () => {
  it('runs a command through the registry, and says so when it cannot run', () => {
    let ran = 0
    let can = true
    registerCommands([{ id: 'test.act', title: 'Act', group: 'Help', run: () => void ran++, enabled: () => can }])
    expect(carryOutOne({ run: 'test.act' })).toBe(true)
    can = false
    expect(carryOutOne({ run: 'test.act' })).toBe(false)
    expect(carryOutOne({ run: 'test.nosuch' })).toBe(false)
    expect(ran).toBe(1)
    unregisterCommands(['test.act'])
  })

  it('selects the shapes of these names and no other, in this order; nothing where one is not there', () => {
    useUI.setState({ selection: { nodeIds: ids(['Order']), edgeIds: [] } })
    expect(carryOutOne({ select: 'Pack' })).toBe(true)
    expect(useUI.getState().selection).toEqual({ nodeIds: ids(['Pack']), edgeIds: [] })
    expect(carryOutOne({ select: ['Ship', 'Order'] })).toBe(true)
    expect(useUI.getState().selection.nodeIds).toEqual(ids(['Ship', 'Order']))
    expect(carryOutOne({ select: ['Order', 'Gone'] })).toBe(false)
    expect(useUI.getState().selection.nodeIds).toEqual(ids(['Ship', 'Order']))
  })

  it('hands text to the field that has the keyboard, as typing does, and to nothing where no field has it', () => {
    expect(fieldInHand()).toBeNull()
    expect(carryOutOne({ type: 'Ship' })).toBe(false)
    const field = document.createElement('textarea')
    document.body.append(field)
    let heard = ''
    field.addEventListener('input', () => (heard = field.value))
    field.focus()
    expect(fieldInHand()).toBe(field)
    expect(carryOutOne({ type: 'Ship' })).toBe(true)
    expect([field.value, heard]).toEqual(['Ship', 'Ship'])
  })

  it('sends a key that is no command to whatever has the keyboard: pressed, then released', () => {
    const field = document.createElement('input')
    document.body.append(field)
    field.focus()
    const heard: string[] = []
    field.addEventListener('keydown', (event) => heard.push(`down ${event.key}`))
    field.addEventListener('keyup', (event) => heard.push(`up ${event.key}`))
    window.addEventListener('keydown', (event) => heard.push(`window ${event.key}`), { once: true })
    expect(carryOutOne({ press: 'Enter' })).toBe(true)
    expect(heard).toEqual(['down Enter', 'window Enter', 'up Enter'])
    // With no field in hand the page itself hears it.
    field.blur()
    const page: string[] = []
    const onKey = (event: KeyboardEvent): void => void page.push(event.key)
    document.body.addEventListener('keydown', onKey)
    expect(carryOutOne({ press: 'Space' })).toBe(true)
    document.body.removeEventListener('keydown', onKey)
    expect(page).toEqual([' '])
  })
})

describe('a task\'s keys', () => {
  it('are carried out in order, and stop at the one that cannot be', async () => {
    const field = document.createElement('textarea')
    document.body.append(field)
    field.focus()
    let closed = false
    field.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') closed = true
    })
    expect(await carryOut([{ type: 'Ship' }, { press: 'Enter' }], wait, () => true)).toBe(true)
    expect([field.value, closed]).toEqual(['Ship', true])
    expect(await carryOut([{ select: 'Gone' }, { select: 'Pack' }], wait, () => true)).toBe(false)
    expect(useUI.getState().selection.nodeIds).toEqual([])
  })

  it('are each told of the moment they are carried out, before a frame has passed: what the act did is on the stores, and nothing a person does next is', async () => {
    let framePassed = false
    const afterFrame = (then: () => void): void => void (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(then) : setTimeout(then, 0))
    registerCommands([{ id: 'test.act', title: 'Act', group: 'Help', run: () => afterFrame(() => (framePassed = true)) }])
    const told: Array<[string[], boolean]> = []
    expect(await carryOut([{ select: 'Pack' }, { run: 'test.act' }], wait, () => true, () => told.push([useUI.getState().selection.nodeIds, framePassed]))).toBe(true)
    unregisterCommands(['test.act'])
    expect(told).toEqual([[ids(['Pack']), false], [ids(['Pack']), false]])
    expect(framePassed).toBe(true)
  })

  it('are not carried out once the turn is no longer the caller\'s', async () => {
    expect(await carryOut([{ select: 'Pack' }], wait, () => false)).toBe(false)
    expect(useUI.getState().selection.nodeIds).toEqual([])
  })
})
