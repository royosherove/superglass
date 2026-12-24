// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FREEHAND_MOST, freehandSet } from '../../freehand/on'
import { createNode } from '../../model/defaults'
import { serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useWireframe } from '../../store/wireframeOn'
import { commandHint, commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, getCommand, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { doc, resetApp, sampleDocument, toasts, ui } from './testkit'
import { chooseSet, TOO_LARGE_FOR_WIRES, WIREFRAME_COMMAND, WIREFRAME_HINT, WIREFRAME_SWITCHED, WIREFRAME_TITLE } from './wireframeWords'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const SWITCH = WIREFRAME_COMMAND
const command = () => getCommand(SWITCH)!
const enabled = () => isEnabled(command())
const ticked = () => command().checked?.() ?? false
const on = () => useWireframe.getState().on
/** The ids of the commands the list of commands finds for what was typed, best first. */
const found = (typed: string) =>
  paletteRows(allCommands(), typed)
    .filter((row): row is PaletteItem => row.type === 'command')
    .map((row) => row.command.id)

/** The sample drawing under the set that draws lines by hand. */
function byHand(): void {
  useDoc.getState().setShapeTheme(freehandSet()!)
}

/** What a standing figure weighs for the pen (src/freehand/on.ts): the drawing of figures below is counted by it. */
const FIGURE_WEIGHS = 80

/** The sample drawing under that set with so many standing figures more. */
function withFigures(count: number): void {
  const drawing = sampleDocument()
  for (const id of Object.keys(drawing.nodes)) delete drawing.nodes[id]
  for (const id of Object.keys(drawing.edges)) delete drawing.edges[id]
  for (let at = 0; at < count; at++) drawing.nodes[`figure-${at}`] = createNode({ id: `figure-${at}`, kind: 'person', layerId: drawing.layers[0].id, x: 40 * at })
  resetApp(drawing)
  byHand()
}

/** The room of a row of the list, as src/commands/defs/rowsAndPlacing.test.ts reckons it. */
const fitsItsRow = (text: string): boolean => WIREFRAME_TITLE.length * 6.1 + text.length * 5.05 <= 496 - 4

beforeAll(() => registerAllCommands())
beforeEach(() => void resetApp())
afterEach(() => useWireframe.setState({ on: false }))

describe('“Wireframe in 3D”', () => {
  it('is a row of the View group with a tick and no key', () => {
    expect(command()).toMatchObject({ title: WIREFRAME_TITLE, group: 'View' })
    expect(command().keys).toBeUndefined()
    expect(command().checked).toBeDefined()
    expect(commandHint(SWITCH)).toBe(WIREFRAME_HINT)
  })

  it.each(['wireframe', 'wireframe in 3d', 'see-through', 'transparent'])('is found by “%s”, and leads the list for its own name', (typed) => {
    byHand()
    expect(found(typed)).toContain(SWITCH)
    expect(found('wireframe in 3d')[0]).toBe(SWITCH)
  })

  it('is greyed under a set that draws exact lines, and names the set to choose', () => {
    expect([enabled(), ticked()]).toEqual([false, false])
    expect(commandUnavailable(SWITCH)).toBe('Choose the icon set Hand-drawn first')
    runCommand(SWITCH)
    expect([on(), toasts()]).toEqual([false, []])
  })

  it('can be turned under the set that draws lines by hand: on, with its tick and its sentence; off again, with the other sentence alone', () => {
    byHand()
    expect([enabled(), ticked(), commandUnavailable(SWITCH)]).toEqual([true, false, undefined])
    runCommand(SWITCH)
    expect([on(), ticked(), toasts()]).toEqual([true, true, [WIREFRAME_SWITCHED.on]])
    runCommand(SWITCH)
    expect([on(), ticked(), toasts()]).toEqual([false, false, [WIREFRAME_SWITCHED.off]])
  })

  it('writes no word into the drawing and leaves Undo no step', () => {
    byHand()
    const written = serializeDocument(doc())
    const steps = useDoc.getState().past.length
    runCommand(SWITCH)
    expect(serializeDocument(doc())).toBe(written)
    expect(useDoc.getState().past).toHaveLength(steps)
  })

  it('is not greyed in the flat view: it switches there, and its sentence says which view shows it', () => {
    byHand()
    ui().setViewMode('2d')
    expect(enabled()).toBe(true)
    runCommand(SWITCH)
    expect([on(), ticked()]).toEqual([true, true])
    expect(toasts()[0]).toContain('3D view')
  })

  it('loses its tick, and keeps its state, where the drawing leaves the set that draws lines by hand', () => {
    byHand()
    runCommand(SWITCH)
    useDoc.getState().setShapeTheme('classic')
    expect([on(), enabled(), ticked()]).toEqual([true, false, false])
    byHand()
    expect([on(), enabled(), ticked()]).toEqual([true, true, true])
  })

  it('is greyed in a drawing whose shapes weigh more than the pen draws wires for, by the count of its figures, and says so', () => {
    const most = FREEHAND_MOST / FIGURE_WEIGHS
    withFigures(most)
    expect([enabled(), commandUnavailable(SWITCH)]).toEqual([true, undefined])
    withFigures(most + 1)
    expect([enabled(), ticked(), commandUnavailable(SWITCH)]).toEqual([false, false, TOO_LARGE_FOR_WIRES])
  })

  it('holds its explanation and each reason to the room of its row, and each saying to 120 letters', () => {
    for (const text of [WIREFRAME_HINT, chooseSet('Hand-drawn'), chooseSet(undefined), TOO_LARGE_FOR_WIRES]) expect(fitsItsRow(text), text).toBe(true)
    for (const said of Object.values(WIREFRAME_SWITCHED)) expect(said.length).toBeLessThanOrEqual(120)
  })
})
