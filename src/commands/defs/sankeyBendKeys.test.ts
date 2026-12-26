// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { agentWayOf } from '../../api/agentWays'
import { budget } from '../../model/testing/sankeys'
import type { ArchDocument, ID } from '../../model/types'
import { bandBowByHand, watchBandDotInHand } from '../../scene/handles/bandBow'
import { IDLE, useHandleState } from '../../scene/handles/handleStore'
import { useDoc } from '../../store/docStore'
import { endBurst } from '../burst'
import { commandUnavailable } from '../meta'
import { commandsForChord, installHotkeys, isEnabled } from '../registry'
import { registerAllCommands } from './index'
import { sankeyBendKeyCommands } from './sankeyBendKeys'
import { DRAG_DOT_FIRST } from './sankeyWords'
import { doc, edge, press, resetApp, select, ui } from './testkit'

/**
 * The keys of the dot of a band of a Sankey in hand (./sankeyBendKeys.ts), pressed as a person presses them: the
 * arrow keys and Delete are the dot's while it is in hand, and do what they did otherwise.
 */

let uninstall = (): void => {}
beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())

/** A band of the budget that bends past 40 each way, on a grid of 20 that shapes snap to. */
const BAND = 'e-Budget-Spending'
const BAR = 'Budget'

function drawing(bow?: number): ArchDocument {
  const made = budget()
  if (bow !== undefined) made.edges[BAND].bow = bow
  return { ...made, settings: { ...made.settings, snapToGrid: true, gridSize: 20 } }
}

const steps = (): number => useDoc.getState().past.length
const bow = (): number | undefined => edge(BAND)?.bow
const inHand = (): ID | null => useHandleState.getState().bandDotInHand
const heard = (chord: string): string | undefined => commandsForChord(chord).find(isEnabled)?.id
const reach = () => bandBowByHand(doc(), BAND, 'curve')!

let stopWatch = (): void => {}
/** The drawing with the band picked alone and, as after a pull, its dot in hand. */
function withDotInHand(bowSaid?: number): void {
  stopWatch()
  resetApp(drawing(bowSaid))
  endBurst()
  select([], [BAND])
  useHandleState.setState({ ...IDLE, bandDotInHand: BAND })
  stopWatch = watchBandDotInHand(BAND)
}

beforeEach(() => withDotInHand())
afterEach(() => stopWatch())

describe('the keys of the dot of a band in hand', () => {
  it('an arrow that points across the flow moves the bend one step of a nudge that way, through straight, and with Shift five steps as far as the band bends', () => {
    expect(reach().most).toBeGreaterThan(40)
    const said: Array<number | undefined> = []
    for (const key of ['ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'Shift+ArrowDown', 'Shift+ArrowDown', 'Shift+ArrowUp']) {
      press(key)
      said.push(bow())
    }
    const { most, least } = reach()
    expect(said).toEqual([20, 40, 20, undefined, -20, undefined, Math.min(100, most), undefined])
    press('Shift+ArrowUp')
    expect([bow(), inHand()]).toEqual([Math.max(-100, least), BAND])
  })

  it('with the grid off a step is one unit', () => {
    useDoc.getState().apply((draft) => void (draft.settings.snapToGrid = false))
    useHandleState.setState({ bandDotInHand: BAND })
    press('ArrowDown')
    press('ArrowDown')
    expect(bow()).toBe(2)
  })

  it('the two arrows along the flow are the dot’s and change nothing: no bend, no shape and no step of Undo', () => {
    withDotInHand(40)
    const before = [doc(), steps()]
    for (const key of ['ArrowLeft', 'ArrowRight', 'Shift+ArrowLeft', 'Shift+ArrowRight']) {
      expect(heard(key), key).toBe(`sankey.bend.${key.startsWith('Shift') ? 'nudgeBig' : 'nudge'}.${key.endsWith('Left') ? 'left' : 'right'}`)
      press(key)
    }
    expect([doc(), steps(), inHand()]).toEqual([...before, BAND])
  })

  it('presses in quick succession are one step of Undo, and a press at the bound lays none', () => {
    withDotInHand(40)
    const before = steps()
    for (let pressed = 0; pressed < 3; pressed++) press('ArrowUp')
    expect([bow(), steps() - before]).toEqual([-20, 1])
    endBurst()
    press('Shift+ArrowUp')
    press('Shift+ArrowUp')
    press('Shift+ArrowUp')
    const atBound = [doc(), steps()]
    expect(bow()).toBe(reach().least)
    endBurst()
    press('ArrowUp')
    expect([doc(), steps()]).toEqual(atBound)
  })

  it('Delete and Backspace straighten the bent band and do not delete it: one step of Undo, the band picked and its dot in hand', () => {
    for (const key of ['Delete', 'Backspace']) {
      withDotInHand(40)
      const before = steps()
      press(key)
      expect([bow(), Object.hasOwn(edge(BAND), 'bow'), steps() - before, ui().selection.edgeIds, inHand()], key).toEqual([undefined, false, 1, [BAND], BAND])
    }
  })

  it('on a band that says no bend Delete deletes the band, with its dot in hand or after a click; and with no dot in hand it deletes a bent band, as it did', () => {
    press('Delete')
    expect(edge(BAND)).toBeUndefined()
    withDotInHand(40)
    press('Delete')
    press('Delete')
    expect(edge(BAND)).toBeUndefined()
    withDotInHand(40)
    useHandleState.setState({ bandDotInHand: null })
    expect(heard('Delete')).toBe('edit.delete')
    press('Delete')
    expect(edge(BAND)).toBeUndefined()
  })

  it('they can run only while the dot is in hand, say why, and leave the keys to a shape and to the point of a loop', () => {
    useHandleState.setState({ bandDotInHand: null })
    for (const command of sankeyBendKeyCommands()) expect([command.hidden, isEnabled(command), commandUnavailable(command.id)], command.id).toEqual([true, false, DRAG_DOT_FIRST])
    select([BAR])
    expect([heard('ArrowDown'), heard('Shift+ArrowDown')]).toEqual(['edit.nudge.down', 'edit.nudgeBig.down'])
    useHandleState.setState({ loopPointInHand: { loopId: 'a>b', trip: 'out', place: 0 } })
    expect([heard('ArrowDown'), heard('Delete')]).toEqual(['edit.homeLoop.point.nudge.down', 'edit.homeLoop.point.remove'])
  })

  it('while the stage is shown to a room none of them changes the drawing', () => {
    withDotInHand(40)
    ui().setPresenting(true)
    const before = doc()
    for (const key of ['ArrowDown', 'Shift+ArrowUp', 'Delete', 'Backspace']) press(key)
    expect(doc()).toBe(before)
    ui().setPresenting(false)
  })

  it('have the operation updateConnector as their way for an agent: its field "bow" bends a band and straightens it', () => {
    for (const command of sankeyBendKeyCommands()) expect(agentWayOf(command.id), command.id).toEqual({ op: 'updateConnector' })
  })
})
