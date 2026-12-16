// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { differsByHomeLoopAlone, homeLoopBends, homeLoopsOf, homeLoopWide, putHomeLoop } from '../../model/homeLoop'
import type { HomeLoop } from '../../model/types'
import { IDLE, useHandleState } from '../../scene/handles/handleStore'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import { allCommands, getCommand, isEnabled, runCommand } from '../registry'
import { ADD_HOME_LOOP, addHomeLoopBetween } from './homeLoop'
import { ADD_POINT, loopIsShaped, PLAIN_SHAPE, putLoopPlain } from './homeLoopShape'
import { ADD_POINT_KEYWORDS, ADD_POINT_TITLE, BEND_IN_2D, NO_ROOM_FOR_POINT, PICK_LOOP_FIRST, PLAIN_ALREADY, PLAIN_TITLE } from './homeLoopWords'
import { registerAllCommands } from './index'
import { doc, resetApp, select, ui } from './testkit'

/** "Put the loop back to its plain shape" on the commands' small document: a loop from Client (a) to Route (b). */

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
  useHandleState.setState({ ...IDLE })
})

const THIN = 0.2
const steps = () => useDoc.getState().past.length
const grey = () => (isEnabled(getCommand(PLAIN_SHAPE)!) ? null : commandUnavailable(PLAIN_SHAPE))
const theLoop = (): HomeLoop => homeLoopsOf(doc())[0]
const width = () => homeLoopWide(theLoop())
/** The commands that the list shows for what is typed, by their ids, the one that leads first. */
const listed = (typed: string): string[] => paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
/** A picked loop from Client to Route that says nothing of its width. */
const withLoop = (): string => {
  addHomeLoopBetween('a', 'b')
  return ui().pickedHomeLoopId as string
}
/** The same loop after a file or an agent made it thin, with a colour, two texts and a hidden trip of its own. */
const withShapedLoop = (): string => {
  const id = withLoop()
  useDoc.getState().updateHomeLoop(id, { wide: THIN, color: '#ff8fb1', outLabel: 'asks', backLabel: 'answers', hidden: 'back' })
  return id
}

const OUT = [{ at: 0.3, by: 2 }]
const BACK = [{ at: 0.5, by: 0.5 }, { at: 0.7, by: 1.5 }]
const points = () => [homeLoopBends(theLoop(), 'out'), homeLoopBends(theLoop(), 'back')]
/** The same loop as a file gives it with points on both sides and no width: no step of Undo is laid for it. */
const withBentLoop = (): string => {
  const id = withLoop()
  useDoc.getState().apply((d) => putHomeLoop(d, { ...theLoop(), outBends: OUT, backBends: BACK }), { history: false })
  return id
}

describe('"Put the loop back to its plain shape"', () => {
  it('stands in the list of commands under this title, in Edit, with no key and no tick; "plain shape" leads with it on a shaped loop', () => {
    const command = getCommand(PLAIN_SHAPE)!
    expect([command.title, PLAIN_TITLE, command.group, command.keys ?? [], command.checked]).toEqual(['Put the loop back to its plain shape', 'Put the loop back to its plain shape', 'Edit', [], undefined])
    withShapedLoop()
    expect(listed('plain shape')[0]).toBe(PLAIN_SHAPE)
    expect(listed('plain')[0]).toBe(PLAIN_SHAPE)
  })

  it('is grey with its reason: while presenting, then with no loop picked, then on a loop that says no width, where running it lays no step', () => {
    expect(grey()).toBe(PICK_LOOP_FIRST)
    withLoop()
    expect(PLAIN_ALREADY).toBe('This loop has its plain shape already')
    expect(grey()).toBe(PLAIN_ALREADY)
    const before = steps()
    runCommand(PLAIN_SHAPE)
    expect([steps(), width()]).toEqual([before, undefined])
    useUI.setState({ presenting: true })
    select(['a'])
    expect(grey()).toBe(commandUnavailable(ADD_HOME_LOOP))
    expect(grey()).toMatch(/^Stop presenting/)
  })

  it('puts a shaped loop back in one step and leaves it picked; Undo gives the very width back and Redo takes it off again', () => {
    const id = withShapedLoop()
    expect([grey(), width()]).toEqual([null, THIN])
    const before = steps()
    runCommand(PLAIN_SHAPE)
    expect([steps(), width(), ui().pickedHomeLoopId]).toEqual([before + 1, undefined, id])
    expect(grey()).toBe(PLAIN_ALREADY)
    useDoc.getState().undo()
    expect([width(), ui().pickedHomeLoopId]).toEqual([THIN, id])
    useDoc.getState().redo()
    expect([width(), ui().pickedHomeLoopId]).toEqual([undefined, id])
  })

  it('changes that loop alone, and of it the width alone: its ends, the shapes it passes, its colour, its texts and its hidden trip stay', () => {
    const id = withShapedLoop()
    const was = doc()
    const { wide, ...rest } = theLoop()
    expect(wide).toBe(THIN)
    runCommand(PLAIN_SHAPE)
    expect(doc()).not.toBe(was)
    expect(differsByHomeLoopAlone(doc(), was, id)).toBe(true)
    expect(theLoop()).toEqual(rest)
    expect(rest).toMatchObject({ home: 'a', end: 'b', color: '#ff8fb1', outLabel: 'asks', backLabel: 'answers', hidden: 'back' })
  })

  it('asks neither the view nor the tool: it runs in the 3D view with the Connect tool in hand', () => {
    withShapedLoop()
    useUI.setState({ viewMode: '3d', tool: 'connect' })
    expect(grey()).toBeNull()
    runCommand(PLAIN_SHAPE)
    expect(width()).toBeUndefined()
  })

  it('a loop that says points and no width is shaped: the command takes the points off in one step, and Undo gives the very lists back', () => {
    const id = withBentLoop()
    expect([grey(), width(), points()]).toEqual([null, undefined, [OUT, BACK]])
    const before = steps()
    runCommand(PLAIN_SHAPE)
    expect([steps(), points(), ui().pickedHomeLoopId]).toEqual([before + 1, [[], []], id])
    expect(Object.keys(theLoop())).toEqual(['id', 'home', 'end', 'color'])
    expect(grey()).toBe(PLAIN_ALREADY)
    useDoc.getState().undo()
    expect(points()).toEqual([OUT, BACK])
  })

  it('a loop that says a width and points loses both in one step, and one Undo gives both back', () => {
    const id = withBentLoop()
    useDoc.getState().updateHomeLoop(id, { wide: THIN })
    const before = steps()
    runCommand(PLAIN_SHAPE)
    expect([steps(), width(), points()]).toEqual([before + 1, undefined, [[], []]])
    useDoc.getState().undo()
    expect([steps(), width(), points()]).toEqual([before, THIN, [OUT, BACK]])
  })

  it('one function asks whether a loop is shaped and one puts it back, in one step', () => {
    withLoop()
    expect(loopIsShaped(theLoop())).toBe(false)
    useDoc.getState().updateHomeLoop(theLoop().id, { wide: 1 })
    expect(loopIsShaped(theLoop())).toBe(true)
    const before = steps()
    putLoopPlain(theLoop())
    expect([steps(), loopIsShaped(theLoop())]).toEqual([before + 1, false])
  })
})

describe('"Add a point to the loop"', () => {
  const greyed = () => (isEnabled(getCommand(ADD_POINT)!) ? null : commandUnavailable(ADD_POINT))
  /** As many points as a side holds, 17 degrees apart. */
  const SIX = [46, 63, 80, 97, 114, 131].map((degrees) => ({ at: (1 - Math.cos((degrees * Math.PI) / 180)) / 2, by: 1.2 }))

  it('stands in the list of commands under its title, in Edit, with no key and no tick, and its title typed finds it on a picked loop', () => {
    const command = getCommand(ADD_POINT)!
    expect([command.title, command.group, command.keys ?? [], command.checked, command.hidden, command.keywords]).toEqual([ADD_POINT_TITLE, 'Edit', [], undefined, undefined, ADD_POINT_KEYWORDS])
    withLoop()
    expect(listed(ADD_POINT_TITLE.toLowerCase())[0]).toBe(ADD_POINT)
    expect(listed('add a point')[0]).toBe(ADD_POINT)
  })

  it('is grey with its reason: with no loop picked, in the 3D view, on a loop of which no side takes one more, where running it lays no step, and while presenting', () => {
    expect(greyed()).toBe(PICK_LOOP_FIRST)
    const id = withLoop()
    expect(greyed()).toBeNull()
    ui().setViewMode('3d')
    expect([greyed(), BEND_IN_2D]).toEqual(['Bend a loop in the 2D view', 'Bend a loop in the 2D view'])
    ui().setViewMode('2d')
    useDoc.getState().updateHomeLoop(id, { outBends: SIX, backBends: SIX })
    expect([greyed(), NO_ROOM_FOR_POINT]).toEqual(['This loop has no room for another point', 'This loop has no room for another point'])
    const before = steps()
    runCommand(ADD_POINT)
    expect([steps(), points().map((side) => side.length)]).toEqual([before, [6, 6]])
    useUI.setState({ presenting: true })
    expect(greyed()).toMatch(/^Stop presenting/)
  })

  it('lays a point at the middle of the way out of the picked loop in one step of Undo, leaves the loop picked and the point in hand, and changes nothing else of the loop; Undo takes the point off again', () => {
    const id = withShapedLoop()
    useDoc.getState().updateHomeLoop(id, { hidden: 'none' })
    const [before, was] = [steps(), theLoop()]
    runCommand(ADD_POINT)
    expect(points()).toEqual([[{ at: expect.closeTo(0.5, 6), by: expect.closeTo(1, 6) }], []])
    expect([steps() - before, ui().pickedHomeLoopId, useHandleState.getState().loopPointInHand]).toEqual([1, id, { loopId: id, trip: 'out', place: 0 }])
    expect({ ...theLoop(), outBends: undefined }).toEqual({ ...was, outBends: undefined })
    useDoc.getState().undo()
    expect(points()).toEqual([[], []])
  })
})
