// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import type { Op } from '../../api/ops'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import { createDocument, createNode } from '../../model/defaults'
import { contentOf } from '../../model/diagrams'
import type { ArchDocument, IconMode, NodeItem } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** "Icons as outlines" in the app's list of commands, for the selection and for the whole drawing: what the two rows write, to which shapes, their tick, what a greyed one says, and how "Icons as made" takes an outline back. */

const OUTLINE = 'look.icons.outline'
const OUTLINE_ALL = 'look.icons.outline.all'
const MONO = 'look.icons.mono'
const MADE = 'look.icons.made'
const MADE_ALL = 'look.icons.made.all'
const CELLAR = 'g1'

const doc = () => useDoc.getState().doc
const steps = () => useDoc.getState().past.length
const command = (id: string) => getCommand(id)!
const modes = (...ids: string[]): Array<IconMode | undefined> => ids.map((id) => doc().nodes[id].style.iconMode)
const keyed = (...ids: string[]): boolean[] => ids.map((id) => 'iconMode' in doc().nodes[id].style)
const ledger = (): NodeItem => (doc().diagrams ?? {})[CELLAR].nodes.ledger

/** A market: a stall and a till (a maker's picture) as icon tiles, a crate as a box, and a ledger as one more tile in the diagram inside the crate. */
function market(): ArchDocument {
  return applyOps(createDocument('Market'), [
    { op: 'setSettings', shapeTheme: 'tiles' },
    { op: 'addShape', id: 'stall', concept: 'database' },
    { op: 'addShape', id: 'till', concept: 'aws-lambda' },
    { op: 'addShape', id: 'crate', kind: 'roundedBox', label: 'Crate' },
    { op: 'createSubDiagram', shape: 'crate', name: 'Cellar' },
    { op: 'addShape', id: 'ledger', concept: 'service', diagram: CELLAR },
  ]).doc
}

/** How many letters a line beside a title has room for, by the reckoning of the list's row (src/commands/defs/rowsAndPlacing.test.ts). */
const roomBeside = (title: string): number => Math.floor((496 - 4 - title.length * 6.1) / 5.05)

beforeAll(() => registerAllCommands())
beforeEach(() => resetApp(market()))

describe('"Icons as outlines"', () => {
  it('is two rows of the group Style, in both interfaces, each with a line that says what it does and no key of its own', () => {
    for (const appMode of ['basic', 'factory'] as const) {
      useUI.setState({ appMode })
      expect([OUTLINE, OUTLINE_ALL].map((id) => [command(id)?.title, command(id)?.group, command(id)?.keys]), appMode).toEqual([
        ['Icons as outlines', 'Style', undefined],
        ['Icons as outlines, whole drawing', 'Style', undefined],
      ])
    }
    expect([OUTLINE, OUTLINE_ALL].map(commandHint)).toEqual(['A see-through tile with its edge and its sign in one ink', 'Every icon, in the diagrams inside shapes too'])
  })

  it('each row has room for its line and for each reason beside its own title', () => {
    expect([OUTLINE, OUTLINE_ALL].map((id) => roomBeside(command(id).title))).toEqual([76, 58])
    select([])
    const nothingSelected = commandUnavailable(OUTLINE) ?? ''
    select(['crate'])
    const noIconSelected = commandUnavailable(OUTLINE) ?? ''
    resetApp(createDocument())
    const noIconDrawn = commandUnavailable(OUTLINE_ALL) ?? ''
    expect([nothingSelected.length, noIconSelected.length, noIconDrawn.length]).toEqual([20, 45, 50])
    for (const line of [commandHint(OUTLINE) ?? '', nothingSelected, noIconSelected]) expect(line.length, line).toBeLessThanOrEqual(roomBeside(command(OUTLINE).title))
    for (const line of [commandHint(OUTLINE_ALL) ?? '', noIconDrawn]) expect(line.length, line).toBeLessThanOrEqual(roomBeside(command(OUTLINE_ALL).title))
  })

  it('the fixture\'s three tiles are pictures, and its box is none', () => {
    expect([doc().nodes.stall.kind, doc().nodes.till.kind, ledger().kind, doc().nodes.crate.kind]).toEqual(['art', 'art', 'art', 'roundedBox'])
  })

  it('draws the selected icons as outlines, a maker\'s picture too, keeps each fill, and leaves a box and the other diagrams as they are: one undo step', () => {
    select(['stall', 'till', 'crate'])
    const fills = [doc().nodes.stall.style.fill, doc().nodes.till.style.fill]
    const before = steps()
    expect(runCommand(OUTLINE)).toBe(true)
    expect(modes('stall', 'till')).toEqual(['outline', 'outline'])
    expect([doc().nodes.stall.style.fill, doc().nodes.till.style.fill]).toEqual(fills)
    expect(keyed('crate')).toEqual([false])
    expect('iconMode' in ledger().style).toBe(false)
    expect(steps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(keyed('stall', 'till')).toEqual([false, false])
  })

  it('takes the place of one colour on the selected icons, in one undo step', () => {
    select(['stall', 'till'])
    runCommand(MONO)
    const before = steps()
    expect(runCommand(OUTLINE)).toBe(true)
    expect(modes('stall', 'till')).toEqual(['outline', 'outline'])
    expect(steps()).toBe(before + 1)
  })

  it('"Icons as made" takes an outline off and leaves no key, in one undo step', () => {
    select(['stall', 'till'])
    runCommand(OUTLINE)
    const before = steps()
    expect(runCommand(MADE)).toBe(true)
    expect(keyed('stall', 'till')).toEqual([false, false])
    expect(steps()).toBe(before + 1)
  })

  it('is ticked while every selected icon is an outline, and run again where it is ticked it writes no undo step', () => {
    const ticked = () => [OUTLINE, MONO, MADE].map((id) => command(id).checked?.())
    select(['stall', 'till', 'crate'])
    expect(ticked()).toEqual([false, false, true])
    runCommand(OUTLINE)
    expect(ticked()).toEqual([true, false, false])
    const before = steps()
    runCommand(OUTLINE)
    expect(steps()).toBe(before)
    select(['stall'])
    runCommand(MADE)
    select(['stall', 'till'])
    expect(ticked()).toEqual([false, false, false])
  })

  it.each([
    [[], 'Select a shape first'],
    [['crate'], 'Select a shape that is drawn as an icon first'],
  ])('with %j selected the row of the selection is greyed and says why, and nothing is written', (selected, why) => {
    select(selected)
    const before = steps()
    expect(isEnabled(command(OUTLINE))).toBe(false)
    expect(commandUnavailable(OUTLINE)).toBe(why)
    expect(runCommand(OUTLINE)).toBe(false)
    expect(steps()).toBe(before)
  })

  it('", whole drawing" draws every icon of the drawing as an outline, in a diagram inside a shape too, whatever is selected: one undo step, and back in one', () => {
    select(['crate'])
    const before = steps()
    expect(runCommand(OUTLINE_ALL)).toBe(true)
    expect(modes('stall', 'till')).toEqual(['outline', 'outline'])
    expect(ledger().style.iconMode).toBe('outline')
    expect(keyed('crate')).toEqual([false])
    expect(steps()).toBe(before + 1)
    // Run again it finds nothing to do, and writes no step.
    runCommand(OUTLINE_ALL)
    expect(steps()).toBe(before + 1)
    expect(runCommand(MADE_ALL)).toBe(true)
    expect(keyed('stall', 'till')).toEqual([false, false])
    expect('iconMode' in ledger().style).toBe(false)
    expect(steps()).toBe(before + 2)
  })

  it('", whole drawing" reaches the diagram under one that is open, and the open one', () => {
    const made = market()
    const open = (made.diagrams ?? {})[CELLAR]
    // The inner diagram on the stage, as the app keeps it while it is open: the root's own content waits in the trail.
    resetApp({ ...made, ...contentOf(open), openDiagramId: CELLAR, trail: [{ ...contentOf(made), diagramId: null, viaNodeId: 'stall' }] })
    expect(runCommand(OUTLINE_ALL)).toBe(true)
    expect((doc().trail ?? [])[0].nodes.stall.style.iconMode).toBe('outline')
    expect(doc().nodes.ledger.style.iconMode).toBe('outline')
  })

  it('in a drawing with no icon the row of the whole drawing is greyed and says why', () => {
    const plain = createDocument()
    plain.nodes.crate = createNode({ id: 'crate', layerId: plain.layers[0].id, kind: 'roundedBox' })
    resetApp(plain)
    const before = steps()
    expect(isEnabled(command(OUTLINE_ALL))).toBe(false)
    expect(commandUnavailable(OUTLINE_ALL)).toBe('This drawing has no shape that is drawn as an icon')
    expect(runCommand(OUTLINE_ALL)).toBe(false)
    expect(steps()).toBe(before)
  })
})

describe('the file after "Icons as outlines" is the file after the operation of an agent, to the letter', () => {
  const outline = { iconMode: 'outline' } as const

  it('for the selected icons: updateShape with the word', () => {
    const before = structuredClone(doc())
    select(['stall', 'till'])
    runCommand(OUTLINE)
    const ops: Op[] = [{ op: 'updateShape', shape: 'stall', style: outline }, { op: 'updateShape', shape: 'till', style: outline }]
    expect(serializeDocument(doc())).toBe(serializeDocument(applyOps(before, ops).doc))
  })

  it('for the whole drawing: updateWhere with everywhere over the shapes that are artwork', () => {
    const before = structuredClone(doc())
    runCommand(OUTLINE_ALL)
    const ops: Op[] = [{ op: 'updateWhere', shapes: { kind: 'art' }, everywhere: true, set: { style: outline } }]
    expect(serializeDocument(doc())).toBe(serializeDocument(applyOps(before, ops).doc))
  })
})
