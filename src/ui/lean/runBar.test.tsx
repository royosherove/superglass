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
import { cardComesWithAStep, cardOnStage } from '../runDebug/shown'
import { ToolLine } from './ToolLine'

/*
 * Build's run bar in the simple UI (UI-v2): it is not on the drawing until a run is on the stage, because the
 * tool line holds “Play” there, which hands the window's parts that fact (./ToolLine.tsx: the line is in the
 * page in every row here). Whether the bar stands is ONE answer (`partShown('playbackBar')`,
 * ../modes/parts.ts, whose own rows hold the rule), and here is who asks it: a component that is drawn by it,
 * as the app is, the card that steps a piece of work, and the sentence that says the speed where no bar shows
 * it. (That the app mounts the bar by it is ./runBarMount.test.ts's; the foot line's fact of how far a run
 * played is ./FootLine.test.tsx's.) The stores, the commands and the run are the real ones, on two connected
 * shapes of the engine's test kit.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const FASTER = 'run.faster'
let page: { host: HTMLDivElement; root: Root }
const said = () => useUI.getState().toasts.map(({ message }) => message)
/** A run of the drawing comes onto the stage, as a press of Play brings one; and leaves it. */
const runComes = () => act(() => useRun.getState().ensure())
const runLeaves = () => act(() => takeRunOff())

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
  it('draws a component that asks again when a run comes onto the stage and when it leaves: no bar, the bar, no bar; and with Build’s classic bars the bar stands at rest', () => {
    const Asks = () => <p>{usePartsShown()('playbackBar') ? 'the bar' : 'no bar'}</p>
    const asked = () => page.host.querySelector('p')?.textContent
    act(() => page.root.render(<><ToolLine /><Asks /></>))
    expect(asked()).toBe('no bar')
    runComes()
    expect(asked()).toBe('the bar')
    runLeaves()
    expect(asked()).toBe('no bar')
    act(() => setClassicBars('build', true))
    expect(asked()).toBe('the bar')
  })

  it('keeps the card that steps a piece of work off a stage that has no bar, and lets it come with a step once the run is on the stage and the bar with it', () => {
    act(() => page.root.render(<ToolLine />))
    act(() => cardComesWithAStep())
    expect([partShown('playbackBar'), cardOnStage()]).toEqual([false, false])
    runComes()
    act(() => cardComesWithAStep())
    expect([partShown('playbackBar'), cardOnStage()]).toEqual([true, true])
  })

  it('says the speed where no bar shows it: “Faster” says it in Build before a run is on the stage, and says nothing once the run is there with the bar; in the classic UI, whose bar stands at rest, it says nothing', () => {
    act(() => page.root.render(<ToolLine />))
    act(() => void runCommand(FASTER))
    expect(said()).toEqual([`Playing at ${useRun.getState().speed}×`])
    act(() => useUI.setState({ toasts: [] }))
    runComes()
    act(() => void runCommand(FASTER))
    expect(said()).toEqual([])
    runLeaves()
    startShell(null)
    act(() => void runCommand(FASTER))
    expect(said()).toEqual([])
  })
})
