// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { createDocument } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { commandUnavailable } from '../meta'
import { getCommand, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { doc, resetApp, toasts } from './testkit'
import { NOTHING_TO_WRITE, WRITE_AS, WRITE_REFUSED, writeAsCommand, writtenSaid } from './writeAsWords'
import type { WrittenAs } from './writeAsWords'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

/** Runs a row as a press of Enter on it does, and waits until the operations are loaded and the drawing is laid. */
async function press(to: WrittenAs): Promise<void> {
  runCommand(writeAsCommand(to))
  await vi.dynamicImportSettled()
  await new Promise((done) => setTimeout(done, 0))
}
const command = (to: WrittenAs) => getCommand(writeAsCommand(to))!
const why = (to: WrittenAs) => (isEnabled(command(to)) ? undefined : commandUnavailable(writeAsCommand(to)))
const steps = (): number => useDoc.getState().past.length

const yard = (): ArchDocument =>
  applyOps(createDocument('Bicycle shop'), [
    { op: 'addShape', id: 'desk', concept: 'service', label: 'Desk' },
    { op: 'addShape', id: 'parts', concept: 'database', label: 'Parts' },
    { op: 'addShape', id: 'weekly', concept: 'schedule', label: 'Weekly' },
    { op: 'connect', from: 'desk', to: 'parts' },
    { op: 'createSubDiagram', shape: 'desk', name: 'Behind the desk' },
    { op: 'addShape', id: 'repair', concept: 'service', label: 'Repair', diagram: 'Behind the desk' },
  ]).doc

beforeAll(() => registerAllCommands())
beforeEach(() => resetApp())

describe('the rows that write a drawing in another notation', () => {
  it.each(['c4', 'threat'] as const)('"%s" does what the operation does, in one step of Undo', async (to) => {
    resetApp(yard())
    const before = steps()
    const drawn = doc()
    await press(to)
    expect(doc().nodes).toEqual(applyOps(drawn, [{ op: 'setNotation', to }]).doc.nodes)
    expect(steps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(doc().nodes).toEqual(drawn.nodes)
  })

  it('turns the diagram that is open and the ones around it, and leaves it open', async () => {
    resetApp(yard())
    useDoc.getState().enterDiagram('desk')
    expect(Object.keys(doc().nodes)).toEqual(['repair'])
    await press('c4')
    expect(doc().nodes.repair.concept).toBe('c4-container')
    useDoc.getState().exitDiagram()
    expect(doc().nodes.desk.concept).toBe('c4-software-system')
  })

  it('says how many changed and how many stay, and the way back', async () => {
    resetApp(yard())
    await press('c4')
    expect(toasts().at(-1)).toBe('3 shapes changed. 1 stays as it is. Undo (Ctrl+Z) brings the drawing back.')
    await press('c4')
    expect(toasts().at(-1)).toBe('No shape changed: 1 shape has no counterpart.')
    await press('none')
    expect(toasts().at(-1)).toBe('3 shapes are what they were again.')
  })

  it('is greyed where it has nothing to do, and says why', async () => {
    resetApp(createDocument('Empty'))
    expect(why('c4')).toBe(NOTHING_TO_WRITE.noShapes)
    resetApp(yard())
    expect([why('c4'), why('none')]).toEqual([undefined, NOTHING_TO_WRITE.noTurned])
    await press('threat')
    expect(why('none')).toBeUndefined()
  })

  it('changes nothing where the way back would leave a zone connected to itself, and says so', async () => {
    const zoned = applyOps(yard(), [{ op: 'addShape', id: 'yard', concept: 'cloud-virtual-network', label: 'Yard' }, { op: 'setNotation', to: 'c4', map: { 'cloud-virtual-network': 'c4-container' } }, { op: 'connect', from: 'yard', to: 'yard' }]).doc
    resetApp(zoned)
    const drawn = doc()
    await press('none')
    expect(doc()).toBe(drawn)
    expect(toasts().at(-1)).toBe(WRITE_REFUSED)
  })

  it('says one shape and several', () => {
    expect(writtenSaid('none', { turned: 1, stay: 2 }, '')).toBe('1 shape is what it was again. 2 stay as they are.')
    expect(writtenSaid('plain', { turned: 0, stay: 0 }, '')).toBe('The drawing is written so already.')
    expect(Object.keys(WRITE_AS)).toEqual(['c4', 'threat', 'plain', 'none'])
  })
})
