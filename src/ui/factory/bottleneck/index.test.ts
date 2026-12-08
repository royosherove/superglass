// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../../commands/defs'
import { viewOfCommand } from '../../../commands/defs/factory'
import { commandHint, commandMeta } from '../../../commands/meta'
import { allCommands, getCommand, isEnabled } from '../../../commands/registry'
import { registerConstraint } from '../../../factory'
import { PUT_IN_THE_CHAT } from '../../../factory/bottleneck/plays/most'
import { constraintOf } from '../../../factory/waits'
import { lineAtReviewer } from '../../../factory/waits/testkit'
import { useKeeping } from '../../../persistence/status'
import { useUI } from '../../../store/uiStore'
import { agent } from '../../agent/agent'
import { factoryViewParts, registerFactoryView } from '../slots'
import { viewHasTab, viewsSentence, viewsWithTab } from '../views'
import { takePlayInHand } from '../whatIfActions'
import { ASK_COPIES, ASK_PUTS } from './bottleneckWords'
import { Card } from './card/Card'
import { BottleneckDock } from './dock/Dock'
import { enter, hint, leave, suggestions } from './enter'
import { Extras } from './Extras'
import { BottleneckPanel } from './panel/Panel'
import { COPY_THE_QUESTION } from './session'
import { useBottleneck } from './store'

/*
 * What the Bottleneck view registers (ai-factory-toc.md, T3.7 and T9.8, item 4): what it plays, its card, its
 * three buttons of the playback bar, how it opens and closes, its hint and what the Agent tab offers there. The
 * tab is there from the first paint, card or no card (`viewHasTab` in
 * ../views.ts): the view is on the strip, its command can run and the welcome card counts five views before this
 * folder has loaded. Registering puts the card and the rest in the view's places and has its own commands found.
 */

// The runtime as it is, but for the door the reading is handed in at: the test looks at what came through it.
vi.mock('../../../factory', async (original) => ({ ...(await original<typeof import('../../../factory')>()), registerConstraint: vi.fn(() => () => {}) }))

/** What the folder handed in at the runtime's door while it loaded: read then, before the test kit clears what a mock saw. */
let handed: Array<Parameters<typeof registerConstraint>[0]> = []

/** The handle the app has for the console and for scripts (src/app/boot.ts), as a page has it before the views' folders load. */
const debug: { factory?: Record<string, unknown> } = { factory: { bottleneck: { playsFor: 'the pure half' }, useRun: 'the runtime' } }

beforeAll(async () => {
  registerAllCommands()
  ;(globalThis as { __arch3d?: unknown }).__arch3d = debug
  await import('./index')
  handed = vi.mocked(registerConstraint).mock.calls.map((call) => call[0])
})
afterAll(() => {
  // Leave the slots as other files of this folder find them.
  registerFactoryView('bottleneck', {})()
  delete (globalThis as { __arch3d?: unknown }).__arch3d
})

describe('the Bottleneck view, as its folder registers it', () => {
  it('plays the load, shows a run the moment it opens, and has its card; it is on the strip, the fifth', () => {
    const parts = factoryViewParts('bottleneck')
    expect(parts.part).toBe('load')
    expect(parts.needsRun).toBe(true)
    expect(parts.Card).toBe(Card)
    expect(viewHasTab('bottleneck')).toBe(true)
    expect(viewsWithTab()).toEqual(['build', 'story', 'simulate', 'observe', 'bottleneck', 'movie', 'phases'])
    expect(viewsSentence(viewsWithTab())).toBe('Seven views of this diagram: Build, Story, Simulate, Observe, Bottleneck, Movie, Phases. Shift+1 to Shift+4 and Alt+Shift+5 move between the first five; Movie and Phases are in the strip of tabs and in Factory, Views.')
  })

  it('registers its side tab, its dock, its three buttons of the playback bar, how it opens and closes, the dock’s start, the fixed hint and five sentences for the agent', () => {
    const parts = factoryViewParts('bottleneck')
    expect(parts.Panel).toBe(BottleneckPanel)
    expect(parts.Dock).toBe(BottleneckDock)
    expect(parts.Extras).toBe(Extras)
    expect(parts.enter).toBe(enter)
    expect(parts.leave).toBe(leave)
    // The dock "Tried" is closed until asked for, 200 px tall (T3.7).
    expect(parts.dock).toEqual({ open: false, height: 200 })
    expect(parts.hint).toBe(hint)
    expect(parts.hint).toBe('Shift+Z tries the one that is picked. Shift+9: the next thing to try. Shift+Y: the bottleneck.')
    expect(parts.suggestions).toBe(suggestions)
    expect(parts.suggestions).toHaveLength(5)
  })

  it('hands the runtime the reading of the bottleneck at once: the rule, asked with Simulate’s verdict', () => {
    expect(handed).toHaveLength(1)
    const read = handed[0]
    const { run, graph, reader } = lineAtReviewer()
    expect(read(run, graph, reader)).toEqual(constraintOf(run, graph, reader, { kind: 'fallsBehind', at: 'reviewer' }))
  })

  it('puts a handle for scripts beside the runtime’s, `window.__arch3d.factory.bottleneck`: the store, the session, and what follows the playhead and lights the chain (T3.7)', () => {
    const own = debug.factory?.bottleneck as Record<string, unknown>
    expect(own.useBottleneck).toBe(useBottleneck)
    expect(Object.keys(own).sort()).toEqual(['lightChain', 'playheadMoved', 'session', 'useBottleneck'])
    expect(typeof (own.session as { handNow?: unknown }).handNow).toBe('function')
    expect(typeof (own.session as { playOnStage?: unknown }).playOnStage).toBe('function')
    // What else the handle held is still there. (In the app the pure half is laid under the view's own names by src/app/boot.ts.)
    expect(debug.factory?.useRun).toBe('the runtime')
  })

  it('takes a thing to try in hand when another view hands one over through the shell', () => {
    useUI.setState({ scenarioId: null })
    expect(takePlayInHand('startLess')).toBe(true)
    expect(Object.values(useBottleneck.getState().cursor)).toEqual(['startLess'])
  })

  it('has the list of commands say what a press of “bottleneck.ask” does: “Copy the question” once the chat has found nobody to ask, the chat’s words again with somebody', () => {
    const says = (): Array<string | undefined> => [getCommand('bottleneck.ask')?.title, commandHint('bottleneck.ask')]
    expect(says()).toEqual([PUT_IN_THE_CHAT, ASK_PUTS])
    agent.store.setState({ service: 'absent' })
    try {
      expect(says()).toEqual([COPY_THE_QUESTION, ASK_COPIES])
      expect(commandMeta('bottleneck.ask')).toMatchObject({ only: 'factory', view: 'bottleneck' })
    } finally {
      agent.store.setState({ service: 'unknown' })
    }
    expect(says()).toEqual([PUT_IN_THE_CHAT, ASK_PUTS])
  })

  it('has “bottleneck.ask” hear a tutorial’s practice drawing too: while one is on the stage the question is copied, and the chat’s words come back when it leaves', () => {
    const title = (): string | undefined => getCommand('bottleneck.ask')?.title
    const keeping = useKeeping.getState()
    expect(title()).toBe(PUT_IN_THE_CHAT)
    useKeeping.setState({ browserCopy: 'practice' })
    try {
      expect(title()).toBe(COPY_THE_QUESTION)
    } finally {
      useKeeping.setState(keeping, true)
    }
    expect(title()).toBe(PUT_IN_THE_CHAT)
  })

  it('registers its own commands, gated to the view; with the card they are no longer out of sight, and the view’s command can run', () => {
    const own = allCommands().filter((command) => viewOfCommand(command.id) === 'bottleneck')
    expect(own.map((command) => command.id)).toContain('bottleneck.go')
    expect(commandMeta('bottleneck.go')).toMatchObject({ only: 'factory', view: 'bottleneck' })
    useUI.setState({ appMode: 'factory', factoryView: 'build' })
    expect(isEnabled(getCommand('factory.view.bottleneck')!)).toBe(true)
  })
})
