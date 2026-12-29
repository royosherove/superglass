// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerEveryCommand } from '../../commands/defs/everyCommand'
import { doc, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { buildFragment, parseFragment, serializeFragment } from '../../commands/fragment'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { drawnAsFile, showLaterNames } from '../../commands/phaseShownTestkit'
import { getCommand, installHotkeys, isEnabled, runCommand } from '../../commands/registry'
import { registerAdvice, useRun } from '../../factory'
import { adviseFactory, drawingLines } from '../../factory/advice'
import { factoryGraph } from '../../factory/runStore'
import { createDocument } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { SELECT_A_SHAPE } from '../../runDebug/words'
import { line, shape, standIn } from '../../startEnd/testing'
import { useDoc } from '../../store/docStore'
import { moveShapesInto } from '../moveInto/door'
import { wrapped } from '../wrap/fixtures'
import { END_POINT, START_POINT } from './ids'
import { pointsOnPage } from './onPage'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * The two commands of a start point and an end point on the real registry, with every command of the app
 * beside them: one point or both on a shape, and many in a diagram. Mostly on a line of hand-offs: Schedule > Agent > Publish, where the drawing reads the Schedule
 * as a start and Publish as an end.
 */

const command = (id: string) => getCommand(id)!
const enabled = (id: string): boolean => isEnabled(command(id))
const saved = (document: ArchDocument): string => JSON.stringify(document)
/** Build's list as the app keeps it: the codes of what it says there is to fix. */
const buildList = (): string[] => (useRun.getState().advice ?? []).map((finding) => finding.code)

let uninstall: () => void
let stopAdvice: () => void

beforeAll(async () => {
  await registerEveryCommand()
  uninstall = installHotkeys(window)
  // Build's list is made by advice, which the Build view registers as the app starts.
  stopAdvice = registerAdvice(adviseFactory)
}, 240_000)
afterAll(() => {
  stopAdvice()
  uninstall()
})

afterEach(drawnAsFile)
beforeEach(() => {
  resetApp(line())
})

describe('“Set start point”, on the selected shapes and on nothing else', () => {
  it('is greyed with nothing selected, and says what to do', () => {
    const before = saved(doc())
    expect(command(START_POINT).title).toBe('Set start point')
    expect(command(END_POINT).title).toBe('Set end point')
    expect(enabled(START_POINT)).toBe(false)
    expect(commandUnavailable(START_POINT)).toBe(SELECT_A_SHAPE)
    runCommand(START_POINT)
    expect(saved(doc())).toBe(before)
  })

  it('sets the field on the selected shape and SAYS NOTHING ON THE PAGE; it is then called “Remove start point”, which leaves no field', () => {
    const before = saved(doc())
    select(['agent'])
    expect(command(START_POINT).title).toBe('Set start point')
    runCommand(START_POINT)
    expect(doc().nodes.agent.startPoint).toBe(true)
    expect(pointsOnPage().get('agent')).toEqual({ start: 'said', end: null })
    expect(toasts()).toEqual([])
    expect(command(START_POINT).title).toBe('Remove start point')
    runCommand(START_POINT)
    expect(doc().nodes.agent.startPoint).toBeUndefined()
    expect(saved(doc())).toBe(before)
    expect(toasts()).toEqual([])
  })

  it('is one Undo step, and Redo brings it back', () => {
    const before = doc()
    select(['agent'])
    runCommand(START_POINT)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
    useDoc.getState().redo()
    expect(doc().nodes.agent.startPoint).toBe(true)
  })

  it('a shape can be both, and the end’s command leaves the start’s word alone', () => {
    select(['agent'])
    runCommand(START_POINT)
    runCommand(END_POINT)
    expect(pointsOnPage().get('agent')).toEqual({ start: 'said', end: 'said' })
    expect([command(START_POINT).title, command(END_POINT).title]).toEqual(['Remove start point', 'Remove end point'])
  })

  it('says under its row in the list of commands that a flag is a sign', () => {
    expect(commandHint(START_POINT)).toBe('A flag marks where a run starts. It changes no run')
    expect(commandHint(END_POINT)).toBe('A flag marks where a run ends. It changes no run')
    expect([command(START_POINT).keys ?? [], command(END_POINT).keys ?? []]).toEqual([[], []])
  })
})

describe('a shape that is one without being told', () => {
  it('“Remove end point” on the end the drawing reads writes false and says ONE message that names the way back; “Set end point” takes the field away again', () => {
    select(['publish'])
    expect(command(END_POINT).title).toBe('Remove end point')
    runCommand(END_POINT)
    expect(doc().nodes.publish.endPoint).toBe(false)
    expect(pointsOnPage().has('publish')).toBe(false)
    expect(toasts()).toEqual(['“Publish” is no longer an end point, though work ends there. “Set end point” brings it back.'])
    expect(drawingLines(doc(), factoryGraph())).toContain('Work starts at Schedule and ends at Publish.')
    expect(command(END_POINT).title).toBe('Set end point')
    runCommand(END_POINT)
    expect(doc().nodes.publish.endPoint).toBeUndefined()
    expect(pointsOnPage().get('publish')).toEqual({ start: null, end: 'read' })
  })

  it('a shape with `true` that the drawing stops reading as a start stays one', () => {
    select(['schedule'])
    useDoc.getState().updateNodes(['schedule'], { startPoint: true })
    useDoc.getState().addEdge({ source: 'agent', target: 'schedule' })
    expect(pointsOnPage().get('schedule')?.start).toBe('said')
  })
})

describe('the name in the message', () => {
  it('is the one that the stage draws', () => {
    showLaterNames({ schedule: 'Night schedule' })
    select(['schedule'])
    runCommand(START_POINT)
    expect(toasts().at(-1)).toContain('Night schedule')
  })
})

describe('several shapes', () => {
  it('counts them in the title; a mixed selection SETS and leaves the one that is a start already as it was, in ONE Undo step', () => {
    const before = doc()
    select(['schedule', 'agent', 'publish'])
    expect(command(START_POINT).title).toBe('Set start point on 3 shapes')
    runCommand(START_POINT)
    expect(['schedule', 'agent', 'publish'].map((id) => doc().nodes[id].startPoint)).toEqual([undefined, true, true])
    expect(ui().selection.nodeIds).toEqual(['schedule', 'agent', 'publish'])
    expect(toasts()).toEqual([])
    expect(command(START_POINT).title).toBe('Remove start point from 3 shapes')
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('removing from several says how many of them the drawing still reads as one', () => {
    select(['schedule', 'agent', 'publish'])
    runCommand(START_POINT)
    runCommand(START_POINT)
    expect(['schedule', 'agent', 'publish'].map((id) => doc().nodes[id].startPoint)).toEqual([false, undefined, undefined])
    expect(toasts()).toEqual(['3 shapes are no longer start points, though work starts at 1 of them. “Set start point” brings them back.'])
  })

  it('forty shapes are marked in one Undo step', () => {
    const many = createDocument('Forty')
    const ids = Array.from({ length: 40 }, (_, index) => `s${index}`)
    ids.forEach((id, index) => shape(many, id, null, `Shape ${index}`, (index % 8) * 220, Math.floor(index / 8) * 220))
    resetApp(many)
    const before = doc()
    select(ids)
    expect(command(END_POINT).title).toBe('Set end point on 40 shapes')
    runCommand(END_POINT)
    expect(ids.every((id) => doc().nodes[id].endPoint === true)).toBe(true)
    expect(pointsOnPage().size).toBe(40)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })
})

describe('which shapes can be marked', () => {
  it('a text and a note cannot: the command is greyed and says what to mark instead', () => {
    for (const [kind, what] of [
      ['text', 'A text'],
      ['note', 'A note'],
    ] as const) {
      useDoc.getState().updateNodes(['agent'], { kind })
      select(['agent'])
      expect(enabled(START_POINT)).toBe(false)
      expect(commandUnavailable(START_POINT)).toBe(`${what} is not a place in a run: mark a shape`)
      expect(commandUnavailable(END_POINT)).toBe(`${what} is not a place in a run: mark a shape`)
    }
  })

  it('a text among shapes is passed over: the title counts the shapes that can wear a flag', () => {
    useDoc.getState().updateNodes(['agent'], { kind: 'text' })
    select(['schedule', 'agent', 'publish'])
    expect(command(END_POINT).title).toBe('Set end point on 2 shapes')
    runCommand(END_POINT)
    expect(doc().nodes.agent.endPoint).toBeUndefined()
    expect(doc().nodes.schedule.endPoint).toBe(true)
  })

  it('a locked shape and a zone can: it is a sign', () => {
    useDoc.getState().updateNodes(['agent'], { kind: 'zone', locked: true })
    select(['agent'])
    runCommand(END_POINT)
    expect(doc().nodes.agent.endPoint).toBe(true)
  })
})

describe('the shape that stands in as the start', () => {
  beforeEach(() => resetApp(standIn()))

  it('“Set start point” on it takes Build’s row out of the list IN THE SAME PRESS, the sentence names it, and the last shape is an end; “Remove” leaves no field and the row is back', () => {
    expect(buildList()).toContain('noSource')
    expect(drawingLines(doc(), factoryGraph())).toContain('Nothing starts work yet.')
    const entries = factoryGraph().entries
    select(['agent'])
    runCommand(START_POINT)
    expect(doc().nodes.agent.startPoint).toBe(true)
    expect(buildList()).not.toContain('noSource')
    expect(drawingLines(doc(), factoryGraph())).toContain('Work starts at Agent and ends at Publish.')
    expect(pointsOnPage().get('publish')).toEqual({ start: null, end: 'read' })
    expect(factoryGraph().entries).toEqual(entries)
    expect(command(START_POINT).title).toBe('Remove start point')
    runCommand(START_POINT)
    expect(doc().nodes.agent.startPoint).toBeUndefined()
    expect(buildList()).toContain('noSource')
    expect(toasts()).toEqual([])
  })
})

describe('the two interfaces', () => {
  it('files the commands with the run’s in AI factory and with the data flow’s in Basic', () => {
    expect([command(START_POINT).group, command(END_POINT).group]).toEqual(['Factory', 'Factory'])
    ui().setAppMode('basic')
    expect([command(START_POINT).group, command(END_POINT).group]).toEqual(['Flow', 'Flow'])
  })

  it('in Basic only what a person set is one: the trigger reads “Set start point”, a set writes true, and switching the interface changes no field', () => {
    ui().setAppMode('basic')
    expect(pointsOnPage().size).toBe(0)
    select(['schedule'])
    expect(command(START_POINT).title).toBe('Set start point')
    select(['agent'])
    runCommand(START_POINT)
    expect(doc().nodes.agent.startPoint).toBe(true)
    expect([...pointsOnPage().keys()]).toEqual(['agent'])
    const inBasic = doc()
    ui().setAppMode('factory')
    expect(doc()).toBe(inBasic)
    expect([...pointsOnPage().keys()]).toEqual(['schedule', 'agent', 'publish'])
  })
})

describe('the word travels with the shape', () => {
  beforeEach(() => {
    useDoc.getState().updateNodes(['agent'], { startPoint: true, endPoint: false })
  })

  it('Duplicate: the copy has both fields', () => {
    select(['agent'])
    runCommand('edit.duplicate')
    const copy = Object.values(doc().nodes).find((node) => node.id !== 'agent' && node.label === 'Agent')
    expect(copy).toMatchObject({ startPoint: true, endPoint: false })
  })

  it('Copy and paste: what is pasted has both fields, and anything but true or false in what is pasted is dropped', () => {
    const copied = serializeFragment(buildFragment(doc(), ['agent'], doc().groundLayerId)!)
    expect(parseFragment(copied)?.nodes[0]).toMatchObject({ label: 'Agent', startPoint: true, endPoint: false })
    const [hostile] = parseFragment(copied.replace('"startPoint":true', '"startPoint":"yes"').replace('"endPoint":false', '"endPoint":0'))?.nodes ?? []
    expect(hostile.label).toBe('Agent')
    expect('startPoint' in hostile || 'endPoint' in hostile).toBe(false)
  })

  it('“Change shape…”: a shape that becomes another concept keeps them', () => {
    useDoc.getState().becomeShape(['agent'], { concept: 'database' })
    expect(doc().nodes.agent).toMatchObject({ concept: 'database', startPoint: true, endPoint: false })
  })

  it('Wrap: the fields are on the shape inside, and the new shape has none', () => {
    const { next, id, inner } = wrapped(doc(), ['agent', 'publish'], { label: 'Group' })
    expect(next.diagrams?.[inner].nodes.agent).toMatchObject({ startPoint: true, endPoint: false })
    expect('startPoint' in next.nodes[id] || 'endPoint' in next.nodes[id]).toBe(false)
  })

  it('Unwrap: the shape that comes back out has both fields', () => {
    const { next, id } = wrapped(doc(), ['agent', 'publish'], { label: 'Group' })
    resetApp(next)
    select([id])
    runCommand('diagram.unwrap')
    expect(doc().nodes[id]).toBeUndefined()
    expect(Object.values(doc().nodes).find((node) => node.label === 'Agent')).toMatchObject({ startPoint: true, endPoint: false })
  })

  it('“Move into”: a shape moved into the diagram inside another has both fields there', () => {
    expect(moveShapesInto(['agent'], 'publish')).toBe(true)
    expect(doc().nodes.agent).toBeUndefined()
    const inside = Object.values(doc().diagrams ?? {}).flatMap((diagram) => Object.values(diagram.nodes))
    expect(inside.find((node) => node.label === 'Agent')).toMatchObject({ startPoint: true, endPoint: false })
  })

  it('a shape turned into a text keeps its field in the file and is in no map', () => {
    useDoc.getState().updateNodes(['agent'], { kind: 'text' })
    expect(doc().nodes.agent.startPoint).toBe(true)
    expect(pointsOnPage().has('agent')).toBe(false)
  })
})
