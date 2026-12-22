// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../commands/defs'
import { press } from '../commands/defs/testkit'
import { allCommands } from '../commands/registry'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { play } from './player'
import { expectSame, HOME, onStage, personNow, personOnStage } from './replayTestkit'

/**
 * The table of commands, walked: every chord of a command, pressed while the keyboard stands on a button of the
 * replay's own, ends the replay before it reaches the page. These rows stand apart from the player's own: the
 * commands, once registered, listen to the drawing themselves.
 */

/** The keys that press a button or walk on from it, as the table spells them. */
const OF_A_BUTTON = ['Enter', 'Space', 'Tab', 'Shift+Tab']

let frames: FrameRequestCallback[] = []

beforeAll(() => registerAllCommands())

beforeEach(() => {
  frames = []
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
  bridge.camera = { getPose: () => HOME, setPose: () => Promise.resolve(), setInputEnabled: () => undefined } as unknown as CameraApi
  useUI.setState({ appMode: 'basic', record: true, presenting: false, exporting: false, diagramTransition: null, viewMode: '2d', projection: 'perspective' })
})

afterEach(() => {
  if (useDoc.getState().inGesture()) useDoc.getState().cancel()
  bridge.camera = null
  vi.unstubAllGlobals()
})

describe.each(['changed', 'just opened'] as const)('the chords of the commands, on a drawing that the person has %s', (work) => {
  it('each ends the replay from one of its own buttons and finds the drawing of the person; Escape reaches nobody; the plain keys of a button stay the button’s', () => {
    const take = personOnStage(work)
    const before = personNow()
    const own = document.createElement('button')
    document.body.append(own)
    const chords = [...new Set(allCommands().flatMap((command) => command.keys ?? []))]
    expect(chords.length).toBeGreaterThan(100)
    let clock = 0
    let ended = 0
    /** Whether the drawing was the person's when the key reached the page. */
    const found: boolean[] = []
    const hears = (): void => void found.push(onStage() === before.doc)
    document.body.addEventListener('keydown', hears)
    const spared: string[] = []
    for (const chord of chords) {
      clock = 0
      const replay = play(take, { now: () => clock, spares: (event) => event.target === own, ended: () => void (ended += 1) })
      clock = 100
      frames.shift()?.(0)
      const until = ended
      found.length = 0
      press(chord, own, chord.endsWith('Space') ? { key: ' ' } : {})
      if (ended === until) spared.push(chord)
      else expect([chord, found]).toEqual([chord, chord === 'Escape' ? [] : [true]])
      replay?.end()
      expectSame(before, personNow())
    }
    document.body.removeEventListener('keydown', hears)
    own.remove()
    expect(spared.sort()).toEqual(OF_A_BUTTON.filter((key) => chords.includes(key)).sort())
  })
})
