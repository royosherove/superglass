// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import { lineInMono } from '../../export/monoWords'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { isBand } from '../../model/sankey'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** "Monospace font" and "Usual font" with connectors selected: the label of each in the font and back, the tick, the steps of Undo, and what a greyed row says. */

const MONO = 'look.font.mono'
const USUAL = 'look.font.usual'
const BOTH = [MONO, USUAL]

const doc = () => useDoc.getState().doc
const shapeStyle = (id: ID) => doc().nodes[id].style
const lineStyle = (id: ID) => doc().edges[id].style
const steps = () => useDoc.getState().past.length
const command = (id: string) => getCommand(id)!
const ticked = () => BOTH.map((id) => command(id).checked?.())
/** Every style of the drawing as text, but for the ones named: what a command must leave as it was. */
const stylesBut = (...ids: ID[]) => JSON.stringify([...Object.values(doc().nodes), ...Object.values(doc().edges)].filter((item) => !ids.includes(item.id)).map((item) => [item.id, item.style]))

beforeAll(() => registerAllCommands())
beforeEach(() => {
  const bakery = createDocument()
  const layerId = bakery.layers[0].id
  bakery.nodes.sign = createNode({ id: 'sign', layerId, kind: 'text' })
  bakery.nodes.recipe = createNode({ id: 'recipe', layerId, kind: 'note', x: 300 })
  bakery.nodes.oven = createNode({ id: 'oven', layerId, kind: 'roundedBox', x: 600 })
  bakery.nodes.rack = createNode({ id: 'rack', layerId, kind: 'roundedBox', x: 900 })
  bakery.edges.belt = createEdge({ id: 'belt', source: 'oven', target: 'rack', label: 'bakes 12 trays' })
  bakery.edges.chute = createEdge({ id: 'chute', source: 'rack', target: 'oven' })
  // A Sankey of two bars and one band.
  bakery.nodes.grain = createNode({ id: 'grain', layerId, kind: 'roundedBox', x: 0, z: 400 })
  bakery.nodes.flour = createNode({ id: 'flour', layerId, kind: 'roundedBox', x: 400, z: 400 })
  bakery.sankeys = { mill: { id: 'mill', at: { x: 0, z: 400 }, along: 500, across: 200 } }
  bakery.edges.milled = { ...createEdge({ id: 'milled', source: 'grain', target: 'flour' }), sankey: 'mill', value: 7 }
  resetApp(bakery)
})

describe('"Monospace font" and "Usual font" with connectors selected', () => {
  it('can both run with one connector selected alone', () => {
    select([], ['belt'])
    expect(BOTH.map((id) => isEnabled(command(id)))).toEqual([true, true])
  })

  it('"Monospace font" writes the word on that connector and on nothing else in one undo step, and Undo takes the key away', () => {
    select([], ['belt'])
    const [before, others] = [steps(), stylesBut('belt')]
    expect(runCommand(MONO)).toBe(true)
    expect(lineStyle('belt').font).toBe('mono')
    expect(stylesBut('belt')).toBe(others)
    expect(steps()).toBe(before + 1)
    useDoc.getState().undo()
    expect('font' in lineStyle('belt')).toBe(false)
  })

  it('"Usual font" leaves no key on the connector, in one undo step', () => {
    select([], ['belt'])
    runCommand(MONO)
    const before = steps()
    expect(runCommand(USUAL)).toBe(true)
    expect('font' in lineStyle('belt')).toBe(false)
    expect(steps()).toBe(before + 1)
  })

  it('one step writes a text, a note and a connector selected together, and a box and a band keep their styles key for key', () => {
    expect(isBand(doc(), doc().edges.milled)).toBe(true)
    select(['sign', 'recipe', 'oven'], ['belt', 'milled'])
    const [before, others] = [steps(), stylesBut('sign', 'recipe', 'belt')]
    expect(runCommand(MONO)).toBe(true)
    expect([shapeStyle('sign').font, shapeStyle('recipe').font, lineStyle('belt').font]).toEqual(['mono', 'mono', 'mono'])
    expect(stylesBut('sign', 'recipe', 'belt')).toBe(others)
    expect(steps()).toBe(before + 1)
    useDoc.getState().undo()
    expect([shapeStyle('sign'), shapeStyle('recipe'), lineStyle('belt')].map((style) => 'font' in style)).toEqual([false, false, false])
  })

  it('each is ticked while every selected text, note and connector that takes a font is set so', () => {
    select([], ['belt', 'milled'])
    expect(ticked()).toEqual([false, true])
    runCommand(MONO)
    expect(ticked()).toEqual([true, false])
    // One of two connectors in the font: neither row holds for both.
    select([], ['belt', 'chute'])
    expect(ticked()).toEqual([false, false])
    // A text in the usual font beside the connector in the font, with a box that takes none.
    select(['sign', 'oven'], ['belt'])
    expect(ticked()).toEqual([false, false])
    runCommand(MONO)
    expect(ticked()).toEqual([true, false])
  })

  it('a ticked row run again writes no undo step', () => {
    select(['sign'], ['belt'])
    runCommand(MONO)
    const before = steps()
    runCommand(MONO)
    expect(steps()).toBe(before)
    runCommand(USUAL)
    runCommand(USUAL)
    expect(steps()).toBe(before + 1)
  })

  it('a connector with no label takes the word', () => {
    select([], ['chute'])
    expect(doc().edges.chute.label).toBe('')
    runCommand(MONO)
    expect(lineStyle('chute').font).toBe('mono')
  })

  it('a connector whose label holds a letter that the font lacks takes the word, and its label is drawn in the usual font', () => {
    // A letter of another script, written by its number.
    const words = `bakes ${String.fromCodePoint(0x9eb5)} trays`
    useDoc.getState().apply((draft) => {
      draft.edges.belt.label = words
    })
    select([], ['belt'])
    runCommand(MONO)
    expect(lineStyle('belt').font).toBe('mono')
    expect(lineInMono(doc().edges.belt, words)).toBe(false)
  })

  it('on a connector that says the font already "Monospace font" makes no step and "Usual font" takes the key', () => {
    useDoc.getState().apply((draft) => {
      draft.edges.belt.style.font = 'mono'
    })
    select([], ['belt'])
    const before = steps()
    runCommand(MONO)
    expect(steps()).toBe(before)
    runCommand(USUAL)
    expect('font' in lineStyle('belt')).toBe(false)
    expect(steps()).toBe(before + 1)
  })

  // The room of a row of the list for its title and its line: src/commands/defs/rowsAndPlacing.test.ts.
  const ROOM = 496 - 4
  const TAKEN = (title: string, line: string) => title.length * 6.1 + line.length * 5.05

  it.each([
    [[], [], 'Select a shape or a connector first'],
    [['oven'], [], 'Select a text, a note or a connector first'],
    [[], ['milled'], 'Select a text, a note or a connector first'],
    [['oven', 'grain'], ['milled'], 'Select a text, a note or a connector first'],
  ])('with shapes %j and connectors %j selected each row is greyed and says why in the room of its row, and nothing is written', (shapes, connectors, why) => {
    select(shapes, connectors)
    const before = steps()
    for (const id of BOTH) {
      expect(isEnabled(command(id)), id).toBe(false)
      expect(command(id).checked?.(), id).toBe(false)
      expect(commandUnavailable(id), id).toBe(why)
      expect(TAKEN(command(id).title, why), id).toBeLessThanOrEqual(ROOM)
      expect(runCommand(id), id).toBe(false)
    }
    expect(steps()).toBe(before)
  })
})
