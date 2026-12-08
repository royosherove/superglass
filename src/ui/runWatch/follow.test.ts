// @vitest-environment jsdom
import { Mesh } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCommands, runCommand } from '../../commands/registry'
import { setBreakMarks } from '../../scene/breakpoints/markAt'
import { useRunDebug } from '../../store/runDebug'
import type { RunStop } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import { TO_BREAKPOINT } from '../breakpoints/ids'
import { HOVER_DELAY } from '../kit/Tooltip'
import { cardStaysMs } from '../settings/cardStayChoices'
import { followPointer, hoverGivesWay, hoverPlaced, hoverShown, hoverTookPlace, inBreakMarkReach, onBreakMark } from './follow'

const page = vi.hoisted(() => ({ stands: true, onStage: true }))
vi.mock('../../factory/breakStop', () => ({ runStandsAtStop: () => page.stands }))
// The stage begins 100 px from the window's left and 50 px from its top.
vi.mock('../../scene/interaction/stage', () => ({ isOnStage: () => page.onStage, stageOrigin: () => ({ left: 100, top: 50 }) }))

/*
 * Who follows the pointer for the watch's hover, on a page without a scene: the marks are handed over as
 * BreakMarks hands them, the pointer moves as the window hears it, and the clock is in hand.
 */

function stamp(shape: string, x: number, y: number, width = 22, height = 27): Mesh {
  const mesh = new Mesh()
  mesh.userData.standing = { shape }
  mesh.userData.box = { x, y, width, height }
  return mesh
}

/** The mark of the stop at "review", 34 x 33 px at (300, 200) of the stage: (400, 250) of the window; a plain mark at "deploy". */
const drawn = (x = 300) => setBreakMarks([stamp('deploy', 500, 200)], stamp('review', x, 200, 34, 33))
const move = (clientX: number, clientY: number) => window.dispatchEvent(new MouseEvent('pointermove', { clientX, clientY }))
const ON_STOP = [417, 266] as const
const ON_PLAIN = [611, 263] as const
const rest = () => vi.advanceTimersByTime(HOVER_DELAY)

let stop: () => void
let told: ReturnType<typeof vi.fn<() => void>>
let untold: () => void

beforeEach(() => {
  vi.useFakeTimers()
  page.stands = true
  page.onStage = true
  useUI.setState({ appMode: 'factory', tool: 'select', gesture: null, panHeld: false, exporting: false, waitCard: null })
  stop = followPointer()
  told = vi.fn<() => void>()
  untold = onBreakMark(told)
  drawn()
})

afterEach(() => {
  untold()
  stop()
  setBreakMarks([], null)
  vi.useRealTimers()
})

describe('the pointer at the mark of a stop', () => {
  it('in the reach the mark holds the pointer at once, and the hover comes after the rest of a tooltip, with no press', () => {
    move(...ON_STOP)
    expect(inBreakMarkReach()).toBe(true)
    expect(hoverShown()).toBeNull()
    vi.advanceTimersByTime(HOVER_DELAY - 1)
    expect(hoverShown()).toBeNull()
    vi.advanceTimersByTime(1)
    expect(hoverShown()).toBe('review')
    // Told twice: the pointer came into the reach, the hover came.
    expect(told).toHaveBeenCalledTimes(2)
  })

  it('six pixels round the mark still hold it; a pixel further does not', () => {
    move(394, 244)
    expect(inBreakMarkReach()).toBe(true)
    move(393, 244)
    expect(inBreakMarkReach()).toBe(false)
  })

  it('a breakpoint the run is not at brings nothing in this sitting, and holds no pointer', () => {
    move(...ON_PLAIN)
    rest()
    expect([inBreakMarkReach(), hoverShown()]).toEqual([false, null])
  })

  it('nothing while no run stands at a stop, off the stage, with another tool in hand, during a gesture, while the wait’s card is up, and in Basic', () => {
    const quiet = (): void => {
      move(ON_STOP[0] + 1, ON_STOP[1])
      move(...ON_STOP)
      rest()
      expect([inBreakMarkReach(), hoverShown()]).toEqual([false, null])
    }
    page.stands = false
    quiet()
    page.stands = true
    page.onStage = false
    quiet()
    page.onStage = true
    for (const patch of [{ tool: 'connect' }, { gesture: { kind: 'pan' } }, { panHeld: true }, { waitCard: { node: 'review' } }, { appMode: 'basic' }] as const) {
      useUI.setState({ appMode: 'factory', tool: 'select', gesture: null, panHeld: false, waitCard: null })
      useUI.setState(patch as never)
      quiet()
    }
  })

  it('out of the reach it stays for as long as a card stays, then goes; back within that time it stays with no second wait', () => {
    const stay = cardStaysMs() as number
    move(...ON_STOP)
    rest()
    move(700, 500)
    expect(inBreakMarkReach()).toBe(false)
    vi.advanceTimersByTime(stay - 1)
    expect(hoverShown()).toBe('review')
    move(...ON_STOP)
    vi.advanceTimersByTime(stay * 5)
    expect(hoverShown()).toBe('review')
    move(700, 500)
    vi.advanceTimersByTime(stay)
    expect(hoverShown()).toBeNull()
  })

  it.each([
    ['a press', () => window.dispatchEvent(new MouseEvent('pointerdown'))],
    ['a key', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', altKey: true }))],
    ['a turn of the wheel', () => window.dispatchEvent(new WheelEvent('wheel', { deltaY: 40 }))],
    ['a tool taken in hand', () => useUI.setState({ tool: 'connect' as never })],
    ['another card that comes', () => hoverGivesWay()],
  ])('%s takes it away at once, and it does not come back while the pointer stays still', (_what, act) => {
    move(...ON_STOP)
    rest()
    expect(hoverShown()).toBe('review')
    act()
    expect(hoverShown()).toBeNull()
    vi.advanceTimersByTime(5000)
    expect(hoverShown()).toBeNull()
  })

  it('while the view moves the mark stands elsewhere in every drawing: the hover is gone at once and comes 450 ms after the mark stood under the pointer', () => {
    move(...ON_STOP)
    rest()
    drawn(310)
    expect(hoverShown()).toBeNull()
    vi.advanceTimersByTime(HOVER_DELAY - 100)
    drawn(305)
    vi.advanceTimersByTime(HOVER_DELAY - 1)
    expect(hoverShown()).toBeNull()
    vi.advanceTimersByTime(1)
    expect(hoverShown()).toBe('review')
  })

  it('a mark that left the pointer brings nothing; the hover comes only where the mark then stands', () => {
    move(...ON_STOP)
    rest()
    drawn(600)
    expect([inBreakMarkReach(), hoverShown()]).toEqual([false, null])
    vi.advanceTimersByTime(5000)
    expect(hoverShown()).toBeNull()
    move(717, 266)
    rest()
    expect(hoverShown()).toBe('review')
  })

  it('a drawing that hands the same marks changes nothing', () => {
    move(...ON_STOP)
    rest()
    drawn()
    drawn()
    expect(hoverShown()).toBe('review')
  })

  it('the next stop under a pointer left on the mark shows itself after a rest, with no move of the pointer', () => {
    move(...ON_STOP)
    rest()
    // Option+J: the key takes the hover away; the run stands at the next stop, whose mark is the same mark.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', altKey: true }))
    expect(hoverShown()).toBeNull()
    useRunDebug.setState({ stopped: { shape: 'review' } as RunStop })
    drawn()
    vi.advanceTimersByTime(HOVER_DELAY - 1)
    expect(hoverShown()).toBeNull()
    vi.advanceTimersByTime(1)
    expect(hoverShown()).toBe('review')
    useRunDebug.setState({ stopped: null })
  })

  it('"to the next pause" where no work arrives at a breakpoint any more: the run stands where it stood, and the hover stays with that stop’s values', () => {
    // The command as the breakpoints' seat registers it, at the day's last stop: it finds none ahead and leaves the run where it is.
    registerCommands([{ id: TO_BREAKPOINT, title: 'To the next pause', group: 'Help', run: () => {} }])
    useRunDebug.setState({ stopped: { shape: 'review' } as RunStop })
    move(...ON_STOP)
    rest()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', altKey: true }))
    runCommand(TO_BREAKPOINT)
    expect(hoverShown()).toBe('review')
    // Any other key still takes it away, and so does the same command by a key that found a later stop (the case above).
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }))
    expect(hoverShown()).toBeNull()
    useRunDebug.setState({ stopped: null })
  })

  it('the place the hover found is handed back with the hover that "to the next pause" gives back, and is forgotten whenever a hover goes for good', () => {
    registerCommands([{ id: TO_BREAKPOINT, title: 'To the next pause', group: 'Help', run: () => {} }])
    const stood = { form: 'noRun', corner: { left: 208, top: 298 } } as const
    move(...ON_STOP)
    rest()
    expect(hoverPlaced()).toBeNull()
    hoverTookPlace(stood)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', altKey: true }))
    expect([hoverShown(), hoverPlaced()]).toEqual([null, null])
    runCommand(TO_BREAKPOINT)
    expect([hoverShown(), hoverPlaced()]).toEqual(['review', stood])
    // The pointer leaves for as long as a card stays: the next hover finds its own place.
    move(700, 500)
    vi.advanceTimersByTime(cardStaysMs() as number)
    expect([hoverShown(), hoverPlaced()]).toEqual([null, null])
  })

  it('when the run goes on the mark of the stop is no longer drawn: the hover is gone at once', () => {
    move(...ON_STOP)
    rest()
    page.stands = false
    setBreakMarks([stamp('deploy', 500, 200), stamp('review', 300, 200)], null)
    expect([inBreakMarkReach(), hoverShown()]).toEqual([false, null])
  })
})
