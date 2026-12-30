// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { NOTATION_NAMES } from '../../api/turnNotation'
import { createDocument } from '../../model/defaults'
import * as notations from '../../model/notations'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { commandUnavailable } from '../meta'
import { getCommand, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { doc, resetApp, toasts } from './testkit'
import type { WhyLeft } from '../../model/notations'
import { NOTHING_TO_WRITE, noneTurns, WHY_STAYS, WRITE_AS, WRITE_REFUSED, writeAsCommand, writtenSaid } from './writeAsWords'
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
const ticked = (): WrittenAs[] => (Object.keys(WRITE_AS) as WrittenAs[]).filter((to) => command(to).checked?.() === true)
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

  it('says how many turned, how many stay and why, and the way back', async () => {
    resetApp(yard())
    await press('c4')
    expect(toasts().at(-1)).toBe('Notation: C4 model. 3 of 4 shapes in 2 diagrams turned. 1 stays as it is: no counterpart. Undo (Ctrl+Z) brings the drawing back.')
    await press('none')
    expect(toasts().at(-1)).toBe('3 shapes are what they were again.')
  })

  it('says one thing at a time: what is said of a turn takes the place of what was said of the one before', async () => {
    resetApp(yard())
    await press('c4')
    await press('threat')
    expect(toasts().filter((said) => said.startsWith('Notation: '))).toEqual([expect.stringContaining('Notation: Threat model.')])
  })

  it('ticks the notation that every shape with a counterpart is written in, and never the way back', async () => {
    resetApp(createDocument('Empty'))
    expect(ticked()).toEqual([])
    resetApp(yard())
    // The shop is drawn in plain shapes from the start.
    expect(ticked()).toEqual(['plain'])
    await press('c4')
    expect(ticked()).toEqual(['c4'])
    await press('threat')
    expect(ticked()).toEqual(['threat'])
    // One shape more, drawn as it always was: the drawing is in no notation whole, and a press turns that one.
    resetApp(applyOps(doc(), [{ op: 'addShape', id: 'till', concept: 'service', label: 'Till' }]).doc)
    expect(ticked()).toEqual([])
    await press('threat')
    expect(toasts().at(-1)).toContain('1 of 5 shapes in 1 diagram turned. 3 were written so already. 1 stays as it is')
    expect(ticked()).toEqual(['threat'])
    expect(command('none').checked).toBeUndefined()
  })

  it('is greyed where no shape would turn, and says why before it is pressed', async () => {
    resetApp(createDocument('Empty'))
    expect(why('c4')).toBe(NOTHING_TO_WRITE.noShapes)
    resetApp(yard())
    expect([why('c4'), why('plain'), why('none')]).toEqual([undefined, NOTHING_TO_WRITE.already, NOTHING_TO_WRITE.noTurned])
    await press('threat')
    expect([why('threat'), why('none')]).toEqual([NOTHING_TO_WRITE.already, undefined])
    resetApp(applyOps(createDocument('Week'), [{ op: 'addShape', id: 'weekly', concept: 'schedule', label: 'Weekly' }]).doc)
    expect([why('c4'), why('none')]).toEqual([noneTurns([{ why: 'partner' }]), NOTHING_TO_WRITE.noTurned])
    expect(noneTurns([{ why: 'partner' }])).toBe('No shape here turns: no counterpart')
  })

  it('works out what would turn once for a drawing, however often the list asks', () => {
    resetApp(yard())
    const walks = vi.spyOn(notations, 'notationTurns')
    for (let asked = 0; asked < 5; asked++) for (const to of Object.keys(WRITE_AS) as WrittenAs[]) void [isEnabled(command(to)), command(to).checked?.()]
    expect(walks).toHaveBeenCalledTimes(Object.keys(WRITE_AS).length)
    walks.mockRestore()
  })

  it('names the causes in the words of the operation', () => {
    const shop = applyOps(createDocument('Causes'), [
      { op: 'addShape', id: 'desk', concept: 'service', label: 'Desk' },
      { op: 'addShape', id: 'weekly', concept: 'schedule', label: 'Weekly' },
      { op: 'addShape', id: 'lantern', label: 'Lantern', parts: { superglass: 'shape/1', parts: [{ is: 'box', at: [0, 0, 0], size: [40, 40, 40] }] } },
    ]).doc
    shop.phases = [
      { id: 'spring', name: 'Spring' },
      { id: 'summer', name: 'Summer' },
    ]
    shop.nodes.desk.later = [{ from: 'summer', concept: 'schedule' }]
    resetApp(shop)
    const answer = applyOps(shop, [{ op: 'setNotation', to: 'c4' }]).results[0].say!.toLowerCase()
    expect(answer).toContain('no counterpart: ')
    const { left } = notations.notationTurns(doc(), { to: 'c4' })
    expect(left).toHaveLength(3)
    for (const why of ['partner', 'figure', 'later'] as const) expect(answer).toContain(WHY_STAYS[why])
    for (const to of ['c4', 'threat', 'plain', 'none'] as const) expect(WRITE_AS[to].row.toLowerCase()).toBe(NOTATION_NAMES[to].toLowerCase())
  })

  it('says of a shape that would lose what a later phase says of it why it stays', () => {
    // By its type: a cause that the operation has and this list has not does not compile.
    const every: Record<Exclude<WhyLeft, 'service'> | 'later', string> = WHY_STAYS
    expect(Object.keys(every)).toEqual(['partner', 'figure', 'away', 'phases', 'later'])
    const left = [{ why: 'phases' }]
    expect(noneTurns(left)).toBe('No shape here turns: turned, they would lose what they say of a later phase')
    expect(writtenSaid('c4', { turned: 1, diagrams: 1, stand: 0, left }, '')).toContain('1 stays as it is: turned, they would lose what they say of a later phase.')
  })

  it('changes nothing where the way back would leave a zone connected to itself, and says so', async () => {
    const zoned = applyOps(yard(), [{ op: 'addShape', id: 'yard', concept: 'cloud-virtual-network', label: 'Yard' }, { op: 'setNotation', to: 'c4', map: { 'cloud-virtual-network': 'c4-container' } }, { op: 'connect', from: 'yard', to: 'yard' }]).doc
    resetApp(zoned)
    const drawn = doc()
    await press('none')
    expect(doc()).toBe(drawn)
    expect(toasts().at(-1)).toBe(WRITE_REFUSED)
  })

  it('says one shape and several, and each cause with its count where there are several', () => {
    const none = { diagrams: 1, stand: 0, left: [] }
    expect(writtenSaid('none', { ...none, turned: 1, left: [{ why: 'away' }, { why: 'away' }] }, '')).toBe('1 shape is what it was again. 2 stay as they are: the pack of what they were is not here.')
    expect(writtenSaid('plain', { ...none, turned: 1 }, '')).toBe('Notation: Plain shapes. 1 of 1 shape turned. Undo brings the drawing back.')
    expect(writtenSaid('threat', { ...none, turned: 4, stand: 1, left: [{ why: 'figure' }, { why: 'partner' }, { why: 'partner' }, { why: 'partner', from: 'spring' }] }, '')).toBe(
      'Notation: Threat model. 4 of 8 shapes turned. 1 was written so already. 3 stay as they are: no counterpart (2); a figure, a picture or an outline of their own (1). 1 turned, but for what they become in a later phase. Undo brings the drawing back.',
    )
    expect(Object.keys(WRITE_AS)).toEqual(['c4', 'threat', 'plain', 'none'])
  })
})
