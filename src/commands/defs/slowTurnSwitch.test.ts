// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { opensTurning, startViewOf } from '../../model/startView'
import type { SavedView } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { commandHint, commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, getCommand, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { SETS_START_VIEW } from './slowTurnSwitch'
import { NO_TURN_INSIDE, SLOW_TURN_COMMAND, TURN_SWITCHED } from './slowTurnWords'
import { doc, resetApp, sampleDocument, toasts } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const SWITCH = SLOW_TURN_COMMAND
const command = () => getCommand(SWITCH)!
const enabled = () => isEnabled(command())
const written = () => serializeDocument(doc())
/** The ids of the commands the list of commands finds for what was typed, best first. */
const found = (typed: string) =>
  paletteRows(allCommands(), typed)
    .filter((row): row is PaletteItem => row.type === 'command')
    .map((row) => row.command.id)

const QUAY: SavedView = { id: 'v_quay', name: 'Quay', pose: { position: [600, 480, 600], target: [0, 0, 0], projection: 'perspective', zoom: 1 }, start: true }
const CHART: SavedView = { id: 'v_chart', name: 'Chart', pose: { position: [0, 900, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 2 }, start: true }

/** The sample drawing with these saved views. */
function withViews(...views: SavedView[]): void {
  const drawing = sampleDocument()
  drawing.views = structuredClone(views)
  resetApp(drawing)
}

beforeAll(() => registerAllCommands())
beforeEach(() => void resetApp())

describe('“Open with a slow turn”', () => {
  it('is a row of the View group with a tick and no key, right after the commands of the start view', () => {
    expect(command()).toMatchObject({ title: 'Open with a slow turn', group: 'View' })
    expect(command().keys).toBeUndefined()
    const ids = allCommands().map((one) => one.id)
    expect(ids.indexOf(SWITCH)).toBeGreaterThan(ids.indexOf('view.startView.clear'))
    expect(commandHint(SWITCH)).toBe('The camera circles the drawing once each time it is opened')
  })

  it.each(['slow turn', 'open with a slow turn', 'orbit', 'spin'])('is found by “%s”', (typed) => {
    withViews(QUAY)
    expect(found(typed)).toContain(SWITCH)
  })

  it('leads the list for its own name', () => {
    withViews(QUAY)
    expect(found('open with a slow turn')[0]).toBe(SWITCH)
  })

  it('switches the turn on for the start view, says so, and one Undo takes it back to the byte', () => {
    withViews(QUAY, { ...CHART, start: undefined })
    const before = written()
    const steps = useDoc.getState().past.length
    expect(command().checked?.()).toBe(false)
    runCommand(SWITCH)
    expect(opensTurning(doc().views)).toBe(true)
    expect(startViewOf(doc().views)?.id).toBe('v_quay')
    expect(doc().views.map((view) => view.slowTurn)).toEqual([true, undefined])
    expect(command().checked?.()).toBe(true)
    expect(toasts()).toEqual([TURN_SWITCHED.on])
    expect(useDoc.getState().past.length).toBe(steps + 1)
    useDoc.getState().undo()
    expect(written()).toBe(before)
  })

  it('switches the turn off again, says that the drawing opens still, and leaves the mark', () => {
    withViews({ ...QUAY, slowTurn: true })
    expect(command().checked?.()).toBe(true)
    runCommand(SWITCH)
    expect(opensTurning(doc().views)).toBe(false)
    expect(doc().views[0]).toEqual(QUAY)
    expect(toasts()).toEqual([TURN_SWITCHED.off])
    useDoc.getState().undo()
    expect(opensTurning(doc().views)).toBe(true)
  })

  it('says one thing at a time: switched on and off again, only the last saying stands', () => {
    withViews(QUAY)
    runCommand(SWITCH)
    runCommand(SWITCH)
    expect(toasts()).toEqual([TURN_SWITCHED.off])
  })

  it('moves no camera and changes no view mode: the command starts no turn', () => {
    withViews(QUAY)
    const camera = resetApp({ ...sampleDocument(), views: [structuredClone(QUAY)] })
    const pose = structuredClone(camera.getPose())
    runCommand(SWITCH)
    expect(camera.getPose()).toEqual(pose)
  })

  it('is greyed where the drawing has no start view, and names the command that makes one', () => {
    withViews({ ...QUAY, start: undefined })
    expect(enabled()).toBe(false)
    expect(commandUnavailable(SWITCH)).toBe('This drawing has no start view: “Set this view as the start view” makes one')
    expect(getCommand(SETS_START_VIEW)?.title).toBe('Set this view as the start view')
    const before = written()
    runCommand(SWITCH)
    expect(written()).toBe(before)
    expect(toasts()).toEqual([])
  })

  it('is greyed where the start view is flat, and says that a flat view does not turn', () => {
    withViews(CHART)
    expect(enabled()).toBe(false)
    expect(commandUnavailable(SWITCH)).toBe('A flat view does not turn: use “Set this view as the start view” in 3D')
  })

  it('shows its tick on a flat start view that says the word in its file, and stays greyed', () => {
    withViews({ ...CHART, slowTurn: true })
    expect(command().checked?.()).toBe(true)
    expect(enabled()).toBe(false)
  })

  it('is greyed inside a shape, where no start view ever turns', () => {
    withViews(QUAY)
    useDoc.getState().createSubDiagram('a')
    useDoc.getState().enterDiagram('a')
    useDoc.getState().setStartView(structuredClone(QUAY.pose))
    expect(enabled()).toBe(false)
    expect(commandUnavailable(SWITCH)).toBe(NO_TURN_INSIDE)
  })

  it('holds each saying to 120 letters and each reason to one line', () => {
    for (const said of Object.values(TURN_SWITCHED)) expect(said.length).toBeLessThanOrEqual(120)
    withViews(CHART)
    expect(commandUnavailable(SWITCH)).toMatch(/^[^\n]{1,120}$/)
  })
})
