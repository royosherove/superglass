// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { motionIsHeld, useMotionHeld } from '../../store/motionHeld'
import { useUI } from '../../store/uiStore'
import { commandHint, commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, getCommand, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { MOTION_HELD_COMMAND, MOTION_HELD_HINT, MOTION_HELD_SWITCHED, MOTION_HELD_TITLE, SYSTEM_REDUCES_MOTION } from './motionHeldWords'
import { doc, resetApp, toasts } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const SWITCH = MOTION_HELD_COMMAND
const command = () => getCommand(SWITCH)!
const enabled = () => isEnabled(command())
const ticked = () => command().checked?.() ?? false
/** The ids of the commands the list of commands finds for what was typed, best first. */
const found = (typed: string) =>
  paletteRows(allCommands(), typed)
    .filter((row): row is PaletteItem => row.type === 'command')
    .map((row) => row.command.id)

/** A mill and a silo, a dashed belt that travels and a glowing pipe that pulses between them. */
function mill(): ArchDocument {
  const drawing = createDocument('Flour mill')
  const layer = drawing.layers[0].id
  drawing.nodes.mill = createNode({ id: 'mill', label: 'Mill', x: 0, z: 0, layerId: layer })
  drawing.nodes.silo = createNode({ id: 'silo', label: 'Silo', x: 500, z: 0, layerId: layer })
  const belt = createEdge({ id: 'belt', source: 'mill', target: 'silo' })
  drawing.edges.belt = { ...belt, style: { ...belt.style, dash: 'dashed', animate: 'march' } }
  const pipe = createEdge({ id: 'pipe', source: 'silo', target: 'mill' })
  drawing.edges.pipe = { ...pipe, style: { ...pipe.style, glow: 0.6, animate: 'pulse' } }
  return drawing
}

/** The system asks for less motion, as src/scene/edges/march.test.ts makes it ask. */
const lessMotionAsked = () => vi.stubGlobal('matchMedia', () => ({ matches: true }))

/** The room of a second line or a reason at the largest text of the interface, beside this title: 35 letters. */
const ROOM_AT_THE_LARGEST = 35

beforeAll(() => registerAllCommands())
beforeEach(() => void resetApp(mill()))
afterEach(() => {
  useMotionHeld.setState({ held: false })
  vi.unstubAllGlobals()
})

describe('“Stop pulsing and moving”', () => {
  it('is a row of the View group with a tick, a second line and no key', () => {
    expect(command()).toMatchObject({ title: MOTION_HELD_TITLE, group: 'View' })
    expect(command().keys).toBeUndefined()
    expect(command().checked).toBeDefined()
    expect(commandHint(SWITCH)).toBe(MOTION_HELD_HINT)
  })

  it.each(['factory', 'basic'] as const)('leads the list for its name and for “stop moving” in the interface %s', (appMode) => {
    useUI.setState({ appMode })
    expect(found(MOTION_HELD_TITLE.toLowerCase())[0]).toBe(SWITCH)
    expect(found('stop moving')[0]).toBe(SWITCH)
  })

  it.each(['factory', 'basic'] as const)('is found by “pause”, “moving dashes” and “glows”, and leads for neither “pause” nor “dashes” in the interface %s', (appMode) => {
    useUI.setState({ appMode })
    for (const typed of ['pause', 'moving dashes', 'glows']) expect(found(typed), typed).toContain(SWITCH)
    for (const typed of ['pause', 'dashes']) expect(found(typed)[0], typed).not.toBe(SWITCH)
  })

  it('is turned by a press: held, with its tick and its sentence; moving again, with the other sentence alone', () => {
    expect([enabled(), ticked(), commandUnavailable(SWITCH)]).toEqual([true, false, undefined])
    runCommand(SWITCH)
    expect([motionIsHeld(), ticked(), toasts()]).toEqual([true, true, [MOTION_HELD_SWITCHED.held]])
    runCommand(SWITCH)
    expect([motionIsHeld(), ticked(), toasts()]).toEqual([false, false, [MOTION_HELD_SWITCHED.moving]])
    runCommand(SWITCH)
    expect(toasts()).toEqual([MOTION_HELD_SWITCHED.held])
  })

  it('leaves the drawing the same object, writes no word into it and leaves Undo no step', () => {
    const drawing = doc()
    const written = serializeDocument(drawing)
    const steps = useDoc.getState().past.length
    for (let press = 0; press < 2; press++) {
      runCommand(SWITCH)
      expect(doc()).toBe(drawing)
      expect(serializeDocument(doc())).toBe(written)
      expect(useDoc.getState().past).toHaveLength(steps)
    }
    expect(doc().edges.belt.style.animate).toBe('march')
    expect(doc().edges.pipe.style.animate).toBe('pulse')
  })

  it('is greyed where the system asks for less motion: a press turns nothing and says nothing, and the row says why', () => {
    lessMotionAsked()
    expect([enabled(), ticked(), commandUnavailable(SWITCH)]).toEqual([false, false, SYSTEM_REDUCES_MOTION])
    runCommand(SWITCH)
    expect([motionIsHeld(), toasts()]).toEqual([false, []])
  })

  it('keeps its tick where the system comes to ask for less motion after it was turned', () => {
    runCommand(SWITCH)
    lessMotionAsked()
    expect([enabled(), ticked(), motionIsHeld()]).toEqual([false, true, true])
  })

  it('can be turned while Play plays and while a picture is not being made', () => {
    useUI.setState({ appMode: 'basic' })
    runCommand('flow.toggle')
    expect(enabled()).toBe(true)
    runCommand(SWITCH)
    expect(motionIsHeld()).toBe(true)
  })

  it('says its name in 23 letters, and its second line and its reason within the room of the row at the largest text', () => {
    expect([MOTION_HELD_TITLE.length, MOTION_HELD_HINT.length, SYSTEM_REDUCES_MOTION.length]).toEqual([23, 27, 26])
    for (const line of [MOTION_HELD_HINT, SYSTEM_REDUCES_MOTION]) expect(line.length, line).toBeLessThanOrEqual(ROOM_AT_THE_LARGEST)
  })

  it('says each of its two sentences in 120 letters at the most, the first with the name of the command that starts the lines again', () => {
    for (const said of Object.values(MOTION_HELD_SWITCHED)) expect(said.length).toBeLessThanOrEqual(120)
    expect(MOTION_HELD_SWITCHED.held).toContain(command().title)
  })

  it('names none of the words that lead to other commands in its title', () => {
    expect(MOTION_HELD_TITLE.toLowerCase().split(' ')).not.toEqual(expect.arrayContaining([expect.stringMatching(/^(pause|dash|dashes|line|lines|connector)$/)]))
  })
})
