// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp } from '../../commands/defs/testkit'
import { runCommand } from '../../commands/registry'
import { useRun } from '../../factory'
import { factoryDoc } from '../../factory/engine/testkit'
import { takeRunOff } from '../../factory/runStore'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { forgetClassicBars, setClassicBars } from '../chrome/leanPlace'
import { asWhereNoFolderCame, folderHasCome } from '../chrome/leanStands'
import { partShown, usePartsShown } from '../modes/parts'
import { STEP_CARD } from '../runDebug/ids'
import { cardComesWithAStep, cardOnStage } from '../runDebug/shown'
import { ToolLine } from './ToolLine'

/*
 * Build's run bar in the simple UI (UI-v2): it is on the drawing only while a person has a run in hand: they
 * played it, stepped it or asked for the card that steps it. Before that, and again after “Back to the start”,
 * the tool line's “Play” stands in for it and hands the window's parts that fact (./ToolLine.tsx: the line is
 * in the page in every row here). Whether the bar stands is ONE answer (`partShown('playbackBar')`,
 * ../modes/parts.ts, whose own rows hold the rule), and here is who asks it: a component that is drawn by it,
 * as the app is, the card that steps a piece of work, and the sentences that say the speed, a piece of work
 * that was sent and what is followed where no bar shows them. (That the app mounts the bar by it is ./runBarMount.test.ts's; the foot line's fact of how far a run
 * played is ./FootLine.test.tsx's.) The stores, the commands and the run are the real ones, on two connected
 * shapes of the engine's test kit.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const FASTER = 'run.faster'
const PLAY_OR_PAUSE = 'run.toggle'
const BACK_TO_START = 'run.restart'
const NEXT_STEP = 'run.stepForward'
const SEND_ONE = 'run.sendOne'
const FOLLOW = 'run.follow'
let page: { host: HTMLDivElement; root: Root }
const said = () => useUI.getState().toasts.map(({ message }) => message)
/** A run of the drawing comes onto the stage, as a press of Play brings one; and leaves it. */
const runComes = () => act(() => useRun.getState().ensure())
const runLeaves = () => act(() => takeRunOff())
const command = (id: string) => act(() => void runCommand(id))
/** Whether the bar is asked for, and whether the card that steps a piece of work is on the stage. */
const barAndCard = () => [partShown('playbackBar'), cardOnStage()]
/** Whether a run is on the stage, whether it plays, and its step: -1 before the first. */
const runNow = () => [useRun.getState().run !== null, useRun.getState().playing, useRun.getState().beat]

beforeEach(() => {
  localStorage.clear()
  resetApp(factoryDoc([{ id: 'a' }, { id: 'b' }], [{ id: 'ab', from: 'a', to: 'b' }]))
  registerAllCommands()
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, dialog: null, toasts: [] })
  startShell('lean')
  folderHasCome()
  page = placeInPage()
})

afterEach(() => {
  takeOutOfPage(page)
  asWhereNoFolderCame()
  runLeaves()
  forgetClassicBars()
  startShell(null)
  useUI.setState({ toasts: [] })
})

describe('Build’s run bar in the simple UI: one answer for everyone who asks whether the bar stands', () => {
  it('draws a component that asks again when a run is played and when it leaves the stage: no bar, the bar, no bar; a run that only comes onto the stage, with nobody playing, brings no bar; and with Build’s classic bars the bar stands at rest', () => {
    const Asks = () => <p>{usePartsShown()('playbackBar') ? 'the bar' : 'no bar'}</p>
    const asked = () => page.host.querySelector('p')?.textContent
    act(() => page.root.render(<><ToolLine /><Asks /></>))
    expect(asked()).toBe('no bar')
    runComes()
    expect(asked()).toBe('no bar')
    command(PLAY_OR_PAUSE)
    expect(asked()).toBe('the bar')
    runLeaves()
    expect(asked()).toBe('no bar')
    act(() => setClassicBars('build', true))
    expect(asked()).toBe('the bar')
  })

  it('keeps the bar and the card at a pause, and takes both off the drawing at “Back to the start”: the run rests on the stage before its first step', () => {
    act(() => page.root.render(<ToolLine />))
    command(PLAY_OR_PAUSE)
    command(PLAY_OR_PAUSE)
    expect([runNow().slice(0, 2), barAndCard()]).toEqual([[true, false], [true, true]])
    command(BACK_TO_START)
    expect([runNow(), barAndCard()]).toEqual([[true, false, -1], [false, false]])
  })

  it('brings the bar and the card back after “Back to the start” with the next Play, with “Next step”, and with the card’s own command', () => {
    act(() => page.root.render(<ToolLine />))
    command(PLAY_OR_PAUSE)
    for (const back of [PLAY_OR_PAUSE, NEXT_STEP, STEP_CARD]) {
      command(BACK_TO_START)
      expect(barAndCard(), `before ${back}`).toEqual([false, false])
      command(back)
      expect(barAndCard(), `after ${back}`).toEqual([true, true])
    }
  })

  it('leaves the bar where it stood outside Build’s own tool line: in another place it stands at the start of a run that nobody played, and with Build’s classic bars it stands after “Back to the start”', () => {
    act(() => page.root.render(<ToolLine />))
    runComes()
    act(() => useUI.setState({ factoryView: 'observe' }))
    expect([runNow().slice(0, 2), partShown('playbackBar')]).toEqual([[true, false], true])
    act(() => useUI.setState({ factoryView: 'build' }))
    expect(partShown('playbackBar')).toBe(false)
    act(() => setClassicBars('build', true))
    command(PLAY_OR_PAUSE)
    command(BACK_TO_START)
    expect([runNow(), partShown('playbackBar')]).toEqual([[true, false, -1], true])
  })

  it('keeps the card that steps a piece of work off a stage that has no bar, and lets it come with a step once the run is on the stage and the bar with it', () => {
    act(() => page.root.render(<ToolLine />))
    act(() => cardComesWithAStep())
    expect([partShown('playbackBar'), cardOnStage()]).toEqual([false, false])
    runComes()
    act(() => cardComesWithAStep())
    expect([partShown('playbackBar'), cardOnStage()]).toEqual([true, true])
  })

  it('says the speed where no bar shows it: “Faster” says it in Build before a run is on the stage and of a run on the stage that nobody played, and says nothing once the run was played and the bar is there; in the classic UI, whose bar stands at rest, it says nothing', () => {
    act(() => page.root.render(<ToolLine />))
    const saysTheSpeed = () => {
      act(() => useUI.setState({ toasts: [] }))
      command(FASTER)
      return said()
    }
    expect(saysTheSpeed()).toEqual([`Playing at ${useRun.getState().speed}×`])
    runComes()
    expect(saysTheSpeed()).toEqual([`Playing at ${useRun.getState().speed}×`])
    command(PLAY_OR_PAUSE)
    expect(saysTheSpeed()).toEqual([])
    runLeaves()
    startShell(null)
    expect(saysTheSpeed()).toEqual([])
  })

  it('says what was done to a run that Build’s bar would show, while that bar is away: “Send one piece of work now” says that one was sent, and “Follow a piece of work” that one is followed and how many steps the run has, then that it stopped; once the run was played and the bar is there both say nothing, and in the classic UI too', () => {
    act(() => page.root.render(<ToolLine />))
    runComes()
    act(() => useRun.getState().setPart('load'))
    const saysAfter = (id: string) => {
      act(() => useUI.setState({ toasts: [] }))
      command(id)
      return said()
    }
    const steps = () => `${useRun.getState().beats} (step|stop)s?\\.`
    expect(saysAfter(SEND_ONE)).toEqual(['One piece of work was sent.'])
    expect(saysAfter(FOLLOW)).toEqual([expect.stringMatching(new RegExp(`^Following one piece of work: ${steps()}$`))])
    expect(saysAfter(FOLLOW)).toEqual([expect.stringMatching(new RegExp(`^Stopped following: ${steps()}$`))])
    command(PLAY_OR_PAUSE)
    command(PLAY_OR_PAUSE)
    expect([partShown('playbackBar'), saysAfter(SEND_ONE), saysAfter(FOLLOW), saysAfter(FOLLOW)]).toEqual([true, [], [], []])
    runLeaves()
    startShell(null)
    runComes()
    act(() => useRun.getState().setPart('load'))
    expect([saysAfter(SEND_ONE), saysAfter(FOLLOW)]).toEqual([[], []])
  })
})
