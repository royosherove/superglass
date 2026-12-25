// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { shapeFillRun } from '../../model/fillRun'
import type { ArchDocument, ID, NodeStyle, ShapeKind } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { commandHint, commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import { allCommands, getCommand, isEnabled, onCommandsChanged, runCommand } from '../registry'
import { turnGradient } from './gradientCommand'
import { ADD_GRADIENT, GRADIENT_COMMAND, NO_GRADIENT_HERE, REMOVE_GRADIENT } from './gradientWords'
import { registerAllCommands } from './index'
import { node, resetApp, select } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())
// The question of a fill that runs, counted: the rows of the cost hold how often the command asks it.
vi.mock('../../model/fillRun', async (original) => {
  const real = await original<typeof import('../../model/fillRun')>()
  return { ...real, shapeFillRun: vi.fn(real.shapeFillRun) }
})

beforeAll(() => {
  registerAllCommands()
})

// The choice of interface outlives a row: every other row reads the list of the full one.
afterEach(() => chooseShell('full'))

const LOAVES: Readonly<Record<string, string>> = { rye: '#c2410c', spelt: '#0f766e', oat: '#7c3aed', corn: '#facc15', malt: '#1e293b' }
const SHOUTED = '#AA33CC'
const SHORT = '#3b7'
const STAMP = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#c2410c" d="M4 4h16v16H4z"/></svg>'

/** A bakery of one layer: five boxes, a box whose fill is written in capitals, one written with three digits, a can, a sticky note, an icon and a zone. */
function bakery(): ArchDocument {
  const drawing = createDocument('Bakery')
  const layerId = drawing.layers[0].id
  const shape = (id: ID, kind: ShapeKind, fill: string, at: number) => createNode({ id, layerId, kind, x: at * 220, z: 0, label: id, style: { fill } })
  const shapes = [
    ...Object.entries(LOAVES).map(([id, fill], at) => shape(id, 'box', fill, at)),
    shape('seeded', 'box', SHOUTED, 5),
    shape('plain', 'box', SHORT, 6),
    shape('tin', 'cylinder', '#64748b', 7),
    shape('slip', 'note', '#fde68a', 8),
    createNode({ id: 'stamp', layerId, x: 9 * 220, z: 0, label: 'stamp', artSvg: STAMP }),
    shape('yard', 'zone', '#e2e8f0', 10),
  ]
  for (const made of shapes) drawing.nodes[made.id] = made
  return drawing
}

const text = () => serializeDocument(useDoc.getState().doc)
const steps = () => useDoc.getState().past.length
const title = () => getCommand(GRADIENT_COMMAND)!.title
const greyed = () => !isEnabled(getCommand(GRADIENT_COMMAND)!)
const runs = (id: ID) => shapeFillRun(node(id)) !== undefined
const press = () => runCommand(GRADIENT_COMMAND)
/** The commands that the list finds for a typing, in their order. */
const found = (typed: string) => paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' ? [row] : []))
/** The words of every style that stand with no value: a word that goes off leaves no key behind. */
/** The bakery with one more box, in the fill that a new box has: the fill that a look of the drawing turns. */
function bakeryWithANewBox(): { drawing: ArchDocument; stock: string } {
  const drawing = bakery()
  drawing.nodes.fresh = createNode({ id: 'fresh', layerId: drawing.layers[0].id, kind: 'box', x: 11 * 220, z: 0, label: 'fresh' })
  return { drawing, stock: drawing.nodes.fresh.style.fill }
}
/** What the command says where the look of the drawing turned the fill of a selected shape. */
const waitsFor = (look: string) => `The look ${look} coloured this fill: choose "Drawing look: As drawn" first, then add the gradient`
const emptyWords = () => Object.values(useDoc.getState().doc.nodes).flatMap((shape) => Object.entries(shape.style).filter(([, value]) => value === undefined).map(([word]) => `${shape.id}.${word}`))

describe('the command that adds a gradient to the fill and takes it off', () => {
  it('lays a run on five selected boxes in one step: one Undo is the drawing before to the byte, one Redo the drawing after', () => {
    resetApp(bakery())
    const before = text()
    const boxes = Object.keys(LOAVES)
    select(boxes)
    press()
    expect(steps()).toBe(1)
    for (const id of boxes) {
      expect(node(id).style.fillFrom, id).toBe(LOAVES[id])
      expect(node(id).style.fillTo, id).toMatch(/^#[0-9a-f]{6}$/)
      expect(node(id).style.fillTo, id).not.toBe(LOAVES[id])
      expect(shapeFillRun(node(id)), id).toMatchObject({ direction: 'down', stops: [{ color: LOAVES[id] }, { color: node(id).style.fillTo }] })
    }
    const after = text()
    expect(after).not.toBe(before)
    runCommand('edit.undo')
    expect(text()).toBe(before)
    runCommand('edit.redo')
    expect(text()).toBe(after)
  })

  it.each([
    ['a box', 'rye', LOAVES.rye],
    ['a box whose fill is written in capitals', 'seeded', SHOUTED],
    ['a box whose fill is written with three digits', 'plain', SHORT],
  ])('added and taken off again on %s: the saved text is the text before to the byte and no word stands empty', (_what, id, fill) => {
    resetApp(bakery())
    const before = text()
    select([id])
    press()
    expect(runs(id)).toBe(true)
    expect(node(id).style.fillFrom).toBe(fill)
    expect(emptyWords()).toEqual([])
    press()
    expect(node(id).style.fill).toBe(fill)
    expect(emptyWords()).toEqual([])
    expect(Object.keys(node(id).style)).not.toEqual(expect.arrayContaining(['fillFrom']))
    expect(text()).toBe(before)
    expect(steps()).toBe(2)
  })

  it('reads Remove only where every selected shape that draws a gradient runs, and adds to those that do not', () => {
    resetApp(bakery())
    select(['rye'])
    expect(title()).toBe(ADD_GRADIENT)
    press()
    expect(title()).toBe(REMOVE_GRADIENT)
    const rye = JSON.stringify(node('rye'))
    select(['rye', 'spelt'])
    expect(title()).toBe(ADD_GRADIENT)
    press()
    expect(JSON.stringify(node('rye'))).toBe(rye)
    expect(runs('spelt')).toBe(true)
    expect(title()).toBe(REMOVE_GRADIENT)
    // A can beside the two that run is passed by: the title still says what a press does to the two.
    select(['rye', 'spelt', 'tin'])
    expect(title()).toBe(REMOVE_GRADIENT)
    press()
    expect([runs('rye'), runs('spelt')]).toEqual([false, false])
    expect(title()).toBe(ADD_GRADIENT)
    select([])
    expect(title()).toBe(ADD_GRADIENT)
  })

  it.each<[shell: Shell, appMode: 'factory' | 'basic']>([
    ['full', 'factory'],
    ['full', 'basic'],
    ['lean', 'factory'],
    ['lean', 'basic'],
  ])('leads for its word under both its titles, and the first row runs: the %s interface, %s', (shell, appMode) => {
    chooseShell(shell)
    resetApp(bakery())
    useUI.setState({ appMode })
    select(['rye'])
    for (const [reads, runsAfter] of [[ADD_GRADIENT, true], [REMOVE_GRADIENT, false]] as const) {
      const [leads] = found('gradient')
      expect([leads.command.id, leads.command.title, leads.enabled], reads).toEqual([GRADIENT_COMMAND, reads, true])
      // What Enter does in the list: the first row is run.
      runCommand(leads.command.id)
      expect(runs('rye'), reads).toBe(runsAfter)
    }
    expect(node('rye').style.fill).toBe(LOAVES.rye)
    expect(steps()).toBe(2)
  })

  it('says in its second line what another press does, under both its titles', () => {
    resetApp(bakery())
    select(['rye'])
    expect([title(), commandHint(GRADIENT_COMMAND)]).toEqual([ADD_GRADIENT, 'Again: takes it off'])
    press()
    expect([title(), commandHint(GRADIENT_COMMAND)]).toEqual([REMOVE_GRADIENT, 'Again: adds one'])
  })

  it('over a shape that has one leads for the words of its title, and “remove” alone leads where it led', () => {
    resetApp(bakery())
    select(['rye'])
    press()
    const ids = (typed: string) => found(typed).map((row) => row.command.id)
    expect(ids('remove gradient')[0]).toBe(GRADIENT_COMMAND)
    expect(ids('remove the gradient')[0]).toBe(GRADIENT_COMMAND)
    expect(ids('remove')[0]).not.toBe(GRADIENT_COMMAND)
  })

  it.each<[where: string, ids: ID[], reason: string]>([
    ['nothing is selected', [], 'Select a shape first'],
    ['a can alone is selected', ['tin'], NO_GRADIENT_HERE],
    ['a sticky note and an icon are selected', ['slip', 'stamp'], NO_GRADIENT_HERE],
  ])('is greyed and says why where %s, and a press writes nothing', (_where, ids, reason) => {
    resetApp(bakery())
    const before = text()
    select(ids)
    expect(greyed()).toBe(true)
    expect(commandUnavailable(GRADIENT_COMMAND)).toBe(reason)
    // Its second line says nothing of another press while no press does anything.
    expect(commandHint(GRADIENT_COMMAND)).toBeUndefined()
    expect(title()).toBe(ADD_GRADIENT)
    press()
    expect(text()).toBe(before)
    expect(steps()).toBe(0)
  })

  it('says in its reason what takes a gradient, in a sentence of its own', () => {
    expect(NO_GRADIENT_HERE).toBe('No selected shape takes a gradient: a plain shape, such as a box or an ellipse, does')
  })

  it('lays a gradient on a zone alone, downward into a shade of its fill, then reads Remove and gives the drawing back to the byte: each press one step', () => {
    resetApp(bakery())
    const before = text()
    select(['yard'])
    expect(greyed()).toBe(false)
    expect(title()).toBe(ADD_GRADIENT)
    press()
    expect(steps()).toBe(1)
    const { fillFrom, fillTo } = node('yard').style
    expect(fillFrom).toBe('#e2e8f0')
    expect(fillTo).toMatch(/^#[0-9a-f]{6}$/)
    expect(fillTo).not.toBe(fillFrom)
    expect(shapeFillRun(node('yard'))).toMatchObject({ direction: 'down', stops: [{ color: fillFrom }, { color: fillTo }] })
    expect(title()).toBe(REMOVE_GRADIENT)
    expect(emptyWords()).toEqual([])
    press()
    expect(text()).toBe(before)
    expect(steps()).toBe(2)
    expect(title()).toBe(ADD_GRADIENT)
  })

  it('lays a gradient on a zone selected with a can: the zone runs and the can is the can before to the byte', () => {
    resetApp(bakery())
    const tin = JSON.stringify(node('tin'))
    select(['tin', 'yard'])
    expect(greyed()).toBe(false)
    press()
    expect(runs('yard')).toBe(true)
    expect(JSON.stringify(node('tin'))).toBe(tin)
    expect(steps()).toBe(1)
  })

  it('is not greyed for a can beside a box: the box runs and the can is the can before to the byte', () => {
    resetApp(bakery())
    const tin = JSON.stringify(node('tin'))
    select(['tin', 'oat'])
    expect(greyed()).toBe(false)
    expect(commandUnavailable(GRADIENT_COMMAND)).toBeUndefined()
    press()
    expect(runs('oat')).toBe(true)
    expect(JSON.stringify(node('tin'))).toBe(tin)
    expect(steps()).toBe(1)
  })

  it.each([
    ['dark', 'Dark'],
    ['neon', 'Neon'],
  ])('under the look %s, over a shape whose fill the look turned, is greyed and names the way out: a press writes nothing, and as drawn again it runs', (look, named) => {
    const { drawing, stock } = bakeryWithANewBox()
    resetApp(drawing)
    runCommand(`look.drawing.${look}`)
    expect(node('fresh').style.fill).not.toBe(stock)
    select(['fresh'])
    const before = text()
    const stepsBefore = steps()
    expect(greyed()).toBe(true)
    expect([commandUnavailable(GRADIENT_COMMAND), commandHint(GRADIENT_COMMAND)]).toEqual([waitsFor(named), undefined])
    const [leads] = found('gradient')
    expect([leads.command.id, leads.command.title, leads.enabled]).toEqual([GRADIENT_COMMAND, ADD_GRADIENT, false])
    press()
    turnGradient()
    expect(text()).toBe(before)
    expect(steps()).toBe(stepsBefore)
    runCommand('look.drawing.none')
    expect(node('fresh').style.fill).toBe(stock)
    expect(greyed()).toBe(false)
    press()
    expect(runs('fresh')).toBe(true)
    expect(node('fresh').style.fillFrom).toBe(stock)
    press()
    expect(node('fresh').style.fill).toBe(stock)
    expect(emptyWords()).toEqual([])
  })

  it('waits under its other title too: a shape that runs between two ends of the colour that the look wrote keeps them, to the byte', () => {
    const { drawing, stock } = bakeryWithANewBox()
    resetApp(drawing)
    runCommand('look.drawing.dark')
    const written = node('fresh').style.fill
    useDoc.getState().apply((draft) => {
      Object.assign(draft.nodes.fresh.style, { fillFrom: written, fillTo: written })
    })
    select(['fresh'])
    expect(runs('fresh')).toBe(true)
    const before = text()
    const stepsBefore = steps()
    expect([title(), greyed(), commandUnavailable(GRADIENT_COMMAND), commandHint(GRADIENT_COMMAND)]).toEqual([REMOVE_GRADIENT, true, waitsFor('Dark'), undefined])
    // Greyed, the row keeps the place that its word gives it: Enter does nothing.
    const [leads] = found('gradient')
    expect([leads.command.id, leads.enabled]).toEqual([GRADIENT_COMMAND, false])
    press()
    turnGradient()
    expect(text()).toBe(before)
    expect(steps()).toBe(stepsBefore)
    runCommand('look.drawing.none')
    expect(node('fresh').style.fill).toBe(stock)
  })

  it('takes a gradient under a look as under none on a shape whose fill the look did not turn: its first colour comes back', () => {
    const { drawing } = bakeryWithANewBox()
    resetApp(drawing)
    runCommand('look.drawing.dark')
    expect(node('rye').style.fill).toBe(LOAVES.rye)
    select(['rye'])
    expect([greyed(), commandUnavailable(GRADIENT_COMMAND)]).toEqual([false, undefined])
    press()
    expect(runs('rye')).toBe(true)
    runCommand('look.drawing.none')
    expect(runs('rye')).toBe(true)
    expect(title()).toBe(REMOVE_GRADIENT)
    press()
    expect(node('rye').style.fill).toBe(LOAVES.rye)
  })

  it('waits for the whole selection where the look turned the fill of one selected shape: no shape is passed by unsaid', () => {
    const { drawing } = bakeryWithANewBox()
    resetApp(drawing)
    runCommand('look.drawing.dark')
    select(['rye', 'fresh', 'tin'])
    const before = text()
    expect([greyed(), commandUnavailable(GRADIENT_COMMAND)]).toEqual([true, waitsFor('Dark')])
    press()
    expect(text()).toBe(before)
    // A can whose fill the look turned asks nothing of the command: it takes no gradient under any look.
    select(['rye', 'tin'])
    expect(greyed()).toBe(false)
  })

  it('lays new ends from the fill that is shown over ends that are no longer drawn, and takes a direction that stood off', () => {
    const drawing = bakery()
    const stale: Partial<NodeStyle> = { fillFrom: '#ffffff', fillTo: '#000000', fillDirection: 'left' }
    Object.assign(drawing.nodes.corn.style, stale)
    resetApp(drawing)
    select(['corn'])
    expect(runs('corn')).toBe(false)
    expect(title()).toBe(ADD_GRADIENT)
    press()
    expect(node('corn').style.fillFrom).toBe(LOAVES.corn)
    expect(Object.keys(node('corn').style)).not.toContain('fillDirection')
    expect(shapeFillRun(node('corn'))).toMatchObject({ direction: 'down' })
    expect(emptyWords()).toEqual([])
  })

  it('writes the registry only where the title turns: twenty changes of the drawing that leave the title write nothing', () => {
    resetApp(bakery())
    select(['malt', 'tin'])
    let written = 0
    const stop = onCommandsChanged(() => (written += 1))
    for (let at = 0; at < 20; at += 1) useDoc.getState().updateNodes(['malt'], { label: `malt ${at}` })
    expect(steps()).toBe(20)
    expect(written).toBe(0)
    press()
    expect(written).toBe(1)
    for (let at = 0; at < 20; at += 1) useDoc.getState().updateNodes(['tin'], { label: `tin ${at}` })
    expect(written).toBe(1)
    press()
    expect(written).toBe(2)
    stop()
  })

  it('asks a kind once whether it draws a gradient, and of the selected shapes no more than up to the first that draws one and does not run', () => {
    const drawing = createDocument('Pantry')
    const layerId = drawing.layers[0].id
    const many = 2000
    const jars = Array.from({ length: many }, (_, at) => `jar${at}`)
    const crates = Array.from({ length: many }, (_, at) => `crate${at}`)
    for (const id of jars) drawing.nodes[id] = createNode({ id, layerId, kind: 'pipe', x: 0, z: 0, label: id })
    for (const id of crates) drawing.nodes[id] = createNode({ id, layerId, kind: 'hexagon', x: 0, z: 0, label: id, style: { fill: '#0f766e' } })
    resetApp(drawing)
    const asked = vi.mocked(shapeFillRun)
    const change = (id: ID, at: number) => useDoc.getState().updateNodes([id], { label: `${id} again ${at}` })

    select(jars)
    asked.mockClear()
    for (let at = 0; at < 20; at += 1) change(jars[at], at)
    expect(greyed()).toBe(true)
    // 2,000 shapes of a kind that draws none: the kind was asked once, when they were selected, and never again.
    expect(asked.mock.calls.length).toBe(0)

    select(crates)
    asked.mockClear()
    for (let at = 0; at < 20; at += 1) change(crates[at], at)
    // 2,000 shapes that draw one, none of which runs: each change asks the first of them and stops.
    expect(asked.mock.calls.length).toBe(20)

    press()
    expect(title()).toBe(REMOVE_GRADIENT)
    asked.mockClear()
    change(crates[0], 99)
    // Every one runs: a change asks them all, since the title says what a press does to each.
    expect(asked.mock.calls.length).toBe(many)
  })

  it('stands in the list of commands in both interfaces, in the group Style, under one id and with no key', () => {
    resetApp(bakery())
    select(['rye'])
    for (const appMode of ['basic', 'factory'] as const) {
      useUI.setState({ appMode })
      const command = getCommand(GRADIENT_COMMAND)!
      expect([command.title, command.group, command.keys, command.keysElsewhere, command.hidden], appMode).toEqual([ADD_GRADIENT, 'Style', undefined, undefined, undefined])
      const leads = found('gradient')[0]
      expect([leads.command.id, leads.enabled], appMode).toEqual([GRADIENT_COMMAND, true])
      // It stands behind until its word is typed whole: the beginning of its title leads where it led.
      expect(found('add a').slice(0, 3).map((row) => row.command.id), appMode).not.toContain(GRADIENT_COMMAND)
    }
    expect(GRADIENT_COMMAND.startsWith('style.fill.')).toBe(false)
    expect(allCommands().filter((command) => /gradient/i.test(command.title)).map((command) => command.id).sort()).toEqual([GRADIENT_COMMAND, 'view.background.gradient'])
  })
})
