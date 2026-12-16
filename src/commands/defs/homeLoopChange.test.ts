// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../../api/ops'
import { layoutHomeLoops } from '../../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { differsByHomeLoopAlone, homeLoopsOf } from '../../model/homeLoop'
import type { HomeLoop } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { homeLoopRefusalSays } from '../../ui/chrome/hints'
import { commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import { allCommands, getCommand, isEnabled, runCommand } from '../registry'
import { ADD_HOME_LOOP, addHomeLoopBetween } from './homeLoop'
import { REVERSE_LOOP } from './homeLoopChange'
import { PICK_LOOP_FIRST, REVERSE_TITLE } from './homeLoopWords'
import { registerAllCommands } from './index'
import { doc, resetApp, ui } from './testkit'

/** What a person changes of a picked loop, on the commands' small document: a loop from Client (a) to Route (b). */

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
})

const steps = () => useDoc.getState().past.length
const grey = (id: string) => (isEnabled(getCommand(id)!) ? null : commandUnavailable(id))
const theLoop = (): HomeLoop => homeLoopsOf(doc())[0]
/** The commands that the list shows for what is typed, by their ids, the one that leads first. */
const listed = (typed: string): string[] => paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
/** A picked loop from Client to Route. */
const withLoop = (): string => {
  addHomeLoopBetween('a', 'b')
  return ui().pickedHomeLoopId as string
}
/** The same loop as a file or an agent leaves it: thin, pink, with a text on each way and its way back hidden. */
const withTellingLoop = (): string => {
  const id = withLoop()
  useDoc.getState().updateHomeLoop(id, { wide: 0.2, color: '#ff8fb1', outLabel: 'asks', backLabel: 'answers', hidden: 'back' })
  return id
}
/** Picks each loop of an example in turn, on the stage. */
function eachLoopOf(sample: string, picked: (id: string) => void): void {
  resetApp(loadSample(sample)!)
  for (const { id } of homeLoopsOf(doc())) {
    useUI.getState().pickHomeLoop(id)
    picked(id)
  }
}

describe('"Reverse the loop"', () => {
  it('stands in the list of commands under this title, in Edit, with no key and no tick; "reverse" leads with it on a picked loop', () => {
    const command = getCommand(REVERSE_LOOP)!
    expect([command.title, REVERSE_TITLE, command.group, command.keys ?? [], command.checked]).toEqual(['Reverse the loop', 'Reverse the loop', 'Edit', [], undefined])
    withLoop()
    expect(listed('reverse')[0]).toBe(REVERSE_LOOP)
  })

  it('is grey with its reason: with no loop picked, where a loop already runs the other way between the two shapes, where running it lays no step, and while presenting', () => {
    expect(grey(REVERSE_LOOP)).toBe(PICK_LOOP_FIRST)
    withLoop()
    expect(grey(REVERSE_LOOP)).toBeNull()
    useDoc.getState().addHomeLoop({ home: 'b', end: 'a' })
    expect(grey(REVERSE_LOOP)).toBe(homeLoopRefusalSays('taken', 'Route', 'Client'))
    expect(grey(REVERSE_LOOP)).toBe('There is already a loop from "Route" to "Client".')
    const before = steps()
    runCommand(REVERSE_LOOP)
    expect([steps(), theLoop().home]).toEqual([before, 'a'])
    useUI.setState({ presenting: true })
    expect(grey(REVERSE_LOOP)).toBe(commandUnavailable(ADD_HOME_LOOP))
    expect(grey(REVERSE_LOOP)).toMatch(/^Stop presenting/)
  })

  it('turns the picked loop round in one step and leaves it picked; Undo gives the very loop back and Redo turns it again', () => {
    const id = withLoop()
    const was = theLoop()
    const before = steps()
    runCommand(REVERSE_LOOP)
    const turned = theLoop()
    expect([steps(), turned.home, turned.end, ui().pickedHomeLoopId]).toEqual([before + 1, 'b', 'a', id])
    useDoc.getState().undo()
    expect(theLoop()).toBe(was)
    expect(ui().pickedHomeLoopId).toBe(id)
    useDoc.getState().redo()
    expect([theLoop(), ui().pickedHomeLoopId]).toEqual([turned, id])
  })

  it('changes that loop alone: its colour and its width stay, and each text and the hidden half stay on their stretch of the ring', () => {
    const id = withTellingLoop()
    const was = doc()
    runCommand(REVERSE_LOOP)
    expect(differsByHomeLoopAlone(doc(), was, id)).toBe(true)
    expect(theLoop()).toMatchObject({ home: 'b', end: 'a', color: '#ff8fb1', wide: 0.2, outLabel: 'answers', backLabel: 'asks', hidden: 'out' })
  })

  it('leaves, to the letter, the loop that the operation updateLoop with "reverse" leaves, also of a loop that passes more shapes; two turns give the loop of the beginning', () => {
    for (const sample of ['loops', 'loops-through']) {
      eachLoopOf(sample, (id) => {
        const was = doc()
        runCommand(REVERSE_LOOP)
        expect(homeLoopsOf(doc())).not.toEqual(homeLoopsOf(was))
        expect(homeLoopsOf(doc())).toEqual(homeLoopsOf(applyOps(was, [{ op: 'updateLoop', loop: id, reverse: true }]).doc))
        runCommand(REVERSE_LOOP)
        expect(homeLoopsOf(doc())).toEqual(homeLoopsOf(was))
      })
    }
  })

  it('a turned loop lies where it lay: every loop of the example of loops keeps its ring and its room, and the turned one runs the other way along it', () => {
    const ring = ({ centre, rx, ry, crowded, unseen }: LaidHomeLoop) => JSON.stringify([...[centre.x, centre.z, rx, ry].map((n) => Math.round(n * 1e6)), crowded, unseen])
    const tips = ({ homeTip, endTip }: LaidHomeLoop) => [homeTip, endTip].map(({ x, z }) => [Math.round(x * 1e6), Math.round(z * 1e6)])
    eachLoopOf('loops', (id) => {
      const before = layoutHomeLoops(doc())
      runCommand(REVERSE_LOOP)
      const after = layoutHomeLoops(doc())
      expect([...after].map(([key, laid]) => [key, ring(laid)])).toEqual([...before].map(([key, laid]) => [key, ring(laid)]))
      expect(tips(after.get(id)!)).toEqual(tips(before.get(id)!).reverse())
    })
  })

  it('asks neither the view nor the tool: it runs in the 3D view with the Connect tool in hand', () => {
    withLoop()
    useUI.setState({ viewMode: '3d', tool: 'connect' })
    expect(grey(REVERSE_LOOP)).toBeNull()
    runCommand(REVERSE_LOOP)
    expect(theLoop().home).toBe('b')
  })
})
