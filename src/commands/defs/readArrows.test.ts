// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { bridge } from '../../scene/bridge'
import { IDLE, useHandleState } from '../../scene/handles/handleStore'
import { startShell } from '../../store/shellChoice'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import type { AnyView } from '../../store/uiStore'
import { keysRest } from '../meta'
import { allCommands, commandsForChord, getCommand, installHotkeys, isEnabled, liveChord } from '../registry'
import { DIRECTIONS } from './edit'
import { registerAllCommands } from './index'
import { doc, position, press, resetApp, select } from './testkit'
import type { FakeCamera } from './testkit'

/**
 * The arrow keys where a run is watched (./readArrows.ts): in the simple UI, in Observe, Story, Simulate,
 * Bottleneck, Movie and a view that was added, an arrow moves the view also while a shape is selected, and
 * Shift with an arrow does nothing. Everywhere else, and in the classic UI, the keys do what they did.
 */

let uninstall = (): void => {}
beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())

/** A view that was added while the app ran. */
const ADDED: AnyView = 'x-costs'
/** Where a run is watched. */
const WATCHED: readonly AnyView[] = ['story', 'simulate', 'observe', 'bottleneck', 'movie', ADDED]
/** Where an arrow is the selected shape's: where a drawing is made, and Phases. */
const SHAPES_OWN: readonly Place[] = ['build', 'phases', 'basic']
type Place = AnyView | 'basic'

const standsIn = (place: Place): void => useUI.setState(place === 'basic' ? { appMode: 'basic' } : { appMode: 'factory', factoryView: place })

/**
 * The commands of a chord that a press of it ran: the listener's own choice, read off the commands themselves.
 * `dry`: the commands are only heard, where what one would do is another file's to hold.
 */
function ranBy(chord: string, init: KeyboardEventInit = {}, dry = false): { ran: string[]; taken: boolean } {
  const heard = (command: { run: () => unknown }) => (dry ? vi.spyOn(command, 'run').mockImplementation(() => undefined) : vi.spyOn(command, 'run'))
  const spies = commandsForChord(chord).map((command) => [command.id, heard(command)] as const)
  const taken = press(chord, document.body, init).defaultPrevented
  const ran = spies.filter(([, spy]) => spy.mock.calls.length > 0).map(([id]) => id)
  for (const [, spy] of spies) spy.mockRestore()
  return { ran, taken }
}

let camera: FakeCamera
beforeEach(() => {
  camera = resetApp()
  useHandleState.setState({ ...IDLE })
  startShell('lean')
})
afterEach(() => {
  startShell('full')
  vi.restoreAllMocks()
})

describe('the arrow keys where a run is watched, in the simple UI', () => {
  it('are five hidden commands, four that repeat on a held key and one for Shift that does not, and none is of the family of the pan with nothing selected', () => {
    const ours = allCommands().filter((command) => command.id.startsWith('view.panPressed.'))
    expect(ours.map((command) => [command.id, command.hidden, command.repeat === true, command.keys])).toEqual([
      ...DIRECTIONS.map(({ id, key }) => [`view.panPressed.${id}`, true, true, [key]]),
      ['view.panPressed.shift', true, false, DIRECTIONS.map(({ key }) => `Shift+${key}`)],
    ])
    expect(new Set(ours.map((command) => command.title)).size).toBe(5)
    expect(ours.filter((command) => command.id.startsWith('view.pan.'))).toEqual([])
  })

  it.each(WATCHED)('in %s an arrow moves the view one step and leaves a selected shape and the document as they were, also with connectors selected beside it', (place) => {
    standsIn(place)
    for (const edgeIds of [[], ['ab']]) {
      select(['a'], edgeIds)
      const before = doc()
      camera.calls.length = 0
      expect(ranBy('ArrowRight')).toEqual({ ran: ['view.panPressed.right'], taken: true })
      expect([doc() === before, camera.calls.map(([name]) => name)]).toEqual([true, ['panBy']])
    }
  })

  it('moves the view exactly as the same arrow does with nothing selected, each of the four ways, and again on a held key', () => {
    standsIn('observe')
    for (const { id, key } of DIRECTIONS) {
      camera.calls.length = 0
      expect(ranBy(key).ran).toEqual([`view.pan.${id}`])
      const [withNothing] = camera.calls
      select(['a'])
      expect(ranBy(key).ran).toEqual([`view.panPressed.${id}`])
      expect(ranBy(key, { repeat: true }).ran).toEqual([`view.panPressed.${id}`])
      expect(camera.calls).toEqual([withNothing, withNothing, withNothing])
      select([])
    }
  })

  it.each(WATCHED)('in %s, with nothing selected or a connector alone, the arrow is the pan’s as before', (place) => {
    standsIn(place)
    expect(ranBy('ArrowRight').ran).toEqual(['view.pan.right'])
    select([], ['ab'])
    expect(ranBy('ArrowRight').ran).toEqual(['view.pan.right'])
  })

  it.each(SHAPES_OWN)('in %s an arrow moves the selected shape, and Shift with it five steps, as before', (place) => {
    standsIn(place)
    select(['a'])
    const stood = position('a')
    expect(ranBy('ArrowRight').ran).toEqual(['edit.nudge.right'])
    expect(position('a')).not.toEqual(stood)
    expect(ranBy('Shift+ArrowRight').ran).toEqual(['edit.nudgeBig.right'])
    expect(camera.calls).toEqual([])
  })

  it.each(WATCHED)('in %s Shift with an arrow and a shape selected does nothing and the press is taken: no shape and no view moves, also on a held key; with nothing selected no command runs', (place) => {
    standsIn(place)
    select(['a'])
    const before = doc()
    for (const { key } of DIRECTIONS) {
      expect(ranBy(`Shift+${key}`)).toEqual({ ran: ['view.panPressed.shift'], taken: true })
      expect(ranBy(`Shift+${key}`, { repeat: true })).toEqual({ ran: [], taken: true })
    }
    expect([doc() === before, camera.calls]).toEqual([true, []])
    select([])
    expect(ranBy('Shift+ArrowRight').ran).toEqual([])
  })

  it('a point of a loop in hand keeps its arrows, and while a person presents none of the five runs by a key', () => {
    standsIn('observe')
    select(['a'])
    useHandleState.setState({ loopPointInHand: { loopId: 'a>b', trip: 'out', place: 0 } })
    expect(ranBy('ArrowRight', {}, true).ran).toEqual(['edit.homeLoop.point.nudge.right'])
    expect(ranBy('Shift+ArrowRight', {}, true).ran).toEqual(['edit.homeLoop.point.nudgeBig.right'])
    useHandleState.setState({ ...IDLE })
    useUI.getState().setPresenting(true)
    const before = doc()
    for (const chord of ['ArrowRight', 'ArrowLeft', 'Shift+ArrowRight']) expect(ranBy(chord).ran.filter((id) => id.startsWith('view.panPressed.'))).toEqual([])
    expect([doc() === before, camera.calls]).toEqual([true, []])
  })

  it('with no camera on the stage the arrow is still not the shape’s: nothing moves', () => {
    standsIn('observe')
    select(['a'])
    bridge.camera = null
    const before = doc()
    expect(ranBy('ArrowRight').ran).toEqual(['view.panPressed.right'])
    expect(doc() === before).toBe(true)
  })
})

describe('the arrow keys in the classic UI', () => {
  it.each([...FACTORY_VIEWS, ADDED, 'basic'] as Place[])('in %s an arrow moves the selected shape and Shift with it five steps, as before', (place) => {
    startShell('full')
    standsIn(place)
    select(['a'])
    expect(ranBy('ArrowRight').ran).toEqual(['edit.nudge.right'])
    expect(ranBy('Shift+ArrowRight').ran).toEqual(['edit.nudgeBig.right'])
    expect(camera.calls).toEqual([])
  })
})

describe('the rows that pan the view', () => {
  /** The places where each of the four rows can run now. */
  function canPanIn(): Place[] {
    return ([...FACTORY_VIEWS, ADDED, 'basic'] as Place[]).filter((place) => {
      standsIn(place)
      const can = DIRECTIONS.map(({ id }) => isEnabled(getCommand(`view.pan.${id}`)!))
      expect(new Set(can).size, `the four answer alike in ${place}`).toBe(1)
      return can[0]
    })
  }
  const EVERYWHERE: Place[] = [...FACTORY_VIEWS, ADDED, 'basic']

  it('can run with a shape selected where the arrow keys move the view, so the arrow that a row prints does what the row says; where an arrow moves the shape they cannot, as before', () => {
    expect(canPanIn(), 'nothing selected').toEqual(EVERYWHERE)
    select(['a'])
    expect(canPanIn(), 'a shape selected').toEqual(WATCHED)
    startShell('full')
    expect(canPanIn(), 'a shape selected, the classic UI').toEqual([])
    select([])
    expect(canPanIn(), 'nothing selected, the classic UI').toEqual(EVERYWHERE)
  })
})

describe('what is printed of the keys of a nudge', () => {
  const NUDGES = DIRECTIONS.flatMap(({ id }) => [`edit.nudge.${id}`, `edit.nudgeBig.${id}`])
  /** The places where the keys of every nudge rest now, and where no key of one is printed. */
  function restIn(): Place[] {
    return ([...FACTORY_VIEWS, ADDED, 'basic'] as Place[]).filter((place) => {
      standsIn(place)
      const rest = NUDGES.map((id) => keysRest(id))
      expect(new Set(rest).size, `the eight answer alike in ${place}`).toBe(1)
      expect(NUDGES.map((id) => liveChord(id) === undefined), `what is printed in ${place}`).toEqual(rest)
      return rest[0]
    })
  }

  it('the keys of the eight nudges rest in the simple UI where a run is watched, whatever is selected, and nowhere else; in the classic UI nowhere', () => {
    expect(NUDGES).toHaveLength(8)
    expect(restIn()).toEqual(WATCHED)
    select(['a'])
    expect(restIn()).toEqual(WATCHED)
    startShell('full')
    expect(restIn()).toEqual([])
  })
})
