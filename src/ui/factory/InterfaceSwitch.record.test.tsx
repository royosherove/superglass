// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { factoryCommands } from '../../commands/defs/factory'
import { modeCommands } from '../../commands/defs/modes'
import { commandUnavailable, splitDefs } from '../../commands/meta'
import { getCommand, registerCommands, unregisterCommands } from '../../commands/registry'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { HOVER_DELAY } from '../kit/Tooltip'
import { MODES } from '../modes/words'
import { InterfaceSwitch } from './InterfaceSwitch'

/**
 * The third part of the classic switch, "Record": a part of the row and no interface. It is drawn with the
 * app's own three commands, so that what the part shows is what the command answers.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const RECORD = MODES.record.command
const IDS = ['factory.interface.factory', 'factory.interface.basic', RECORD]
const appsOwn = () => splitDefs([...factoryCommands(), ...modeCommands()].filter((def) => IDS.includes(def.id)))

let page: ReturnType<typeof placeInPage>

const parts = () => [...document.querySelectorAll<HTMLButtonElement>('.factory-interface [role="radio"]')]
const part = (name: string) => parts().find((one) => one.textContent === name)!
const lit = () => parts().filter((one) => one.getAttribute('aria-checked') === 'true').map((one) => one.textContent)
const greyed = () => parts().filter((one) => one.disabled).map((one) => one.textContent)
const press = (name: string) => act(() => part(name).click())
const now = () => ({ interface: useUI.getState().appMode, record: useUI.getState().record, lit: lit() })

/** What a part says at a rest of the pointer. */
function atRest(on: Element): string {
  const pointer = (kind: string) => {
    const event = new MouseEvent(kind, { bubbles: true })
    Object.defineProperty(event, 'pointerType', { value: 'mouse' })
    act(() => void on.dispatchEvent(event))
  }
  pointer('pointerover')
  act(() => void vi.advanceTimersByTime(HOVER_DELAY))
  const said = document.querySelector('.k-tooltip')?.textContent ?? ''
  pointer('pointerout')
  act(() => void vi.advanceTimersByTime(HOVER_DELAY))
  return said
}

function draw(appMode: 'basic' | 'factory', record = false): void {
  act(() => useUI.setState({ appMode, record, presenting: false }))
  act(() => page.root.render(<InterfaceSwitch />))
}

beforeEach(() => {
  vi.useFakeTimers()
  page = placeInPage()
})

afterEach(() => {
  takeOutOfPage(page)
  unregisterCommands(IDS)
  act(() => useUI.setState({ appMode: 'factory', record: false, presenting: false }))
  vi.useRealTimers()
})

describe('the interface switch with its third part, with the app’s own commands', () => {
  beforeEach(() => registerCommands(appsOwn()))

  it('shows three parts in Basic and in AI factory, “Record” after “Basic”', () => {
    draw('basic')
    expect(parts().map((one) => one.textContent)).toEqual(['AI factory', 'Basic', MODES.record.title])
    draw('factory')
    expect(parts().map((one) => one.textContent)).toEqual(['AI factory', 'Basic', MODES.record.title])
  })

  it('lights “Record” only while Record is on: “Basic” in Basic without it, “AI factory” there', () => {
    draw('basic')
    expect(lit()).toEqual(['Basic'])
    draw('basic', true)
    expect(lit()).toEqual([MODES.record.title])
    draw('factory')
    expect(lit()).toEqual(['AI factory'])
  })

  it('a press on “Record” in Basic runs the command: Basic stays the interface and Record is on', () => {
    draw('basic')
    const run = vi.spyOn(getCommand(RECORD)!, 'run')
    press(MODES.record.title)
    expect([run.mock.calls.length, now()]).toEqual([1, { interface: 'basic', record: true, lit: [MODES.record.title] }])
  })

  it('a press on “Basic” turns Record off by the same command, and a press on “AI factory” leaves both', () => {
    draw('basic', true)
    const run = vi.spyOn(getCommand(RECORD)!, 'run')
    press('Basic')
    expect([run.mock.calls.length, now()]).toEqual([1, { interface: 'basic', record: false, lit: ['Basic'] }])
    press(MODES.record.title)
    press('AI factory')
    expect(now()).toEqual({ interface: 'factory', record: false, lit: ['AI factory'] })
  })

  it('from AI factory one press runs the command of Basic and then the command of Record, in that order: Basic with Record on', () => {
    draw('factory')
    expect(greyed()).toEqual([])
    const order: string[] = []
    for (const id of ['factory.interface.basic', RECORD]) {
      const command = getCommand(id)!
      const run = command.run
      vi.spyOn(command, 'run').mockImplementation(() => {
        order.push(id)
        return run()
      })
    }
    press(MODES.record.title)
    expect([order, now()]).toEqual([['factory.interface.basic', RECORD], { interface: 'basic', record: true, lit: [MODES.record.title] }])
  })

  it('in Basic it is greyed where its command is refused, and says the command’s reason at a rest', () => {
    draw('basic')
    expect([greyed(), atRest(part(MODES.record.title))]).toEqual([[], ''])
    act(() => useUI.setState({ presenting: true }))
    const reason = commandUnavailable(RECORD)
    expect(reason).toBeTruthy()
    expect([greyed(), atRest(part(MODES.record.title))]).toEqual([[MODES.record.title], reason])
  })

  it('is not greyed while it is lit, whatever the command says then', () => {
    draw('basic', true)
    act(() => useUI.setState({ presenting: true }))
    expect(greyed()).toEqual([])
  })
})

describe('the third part in AI factory where the way to Basic is refused', () => {
  /** Whether the stand-in for the command of Basic lets itself be run. */
  let allows = true
  const WHY = 'Made-up reason of the way to Basic'
  const wayToBasic = () => ({ id: 'factory.interface.basic', title: 'Stand-in', group: 'Factory' as const, run: vi.fn(), enabled: () => allows, meta: { unavailable: WHY } })

  beforeEach(() => {
    allows = true
    // The app's own command of Record first: the stand-in's reason is laid after the app's own table of reasons.
    const record = appsOwn().filter((command) => command.id === RECORD)
    registerCommands([...record, ...splitDefs([wayToBasic()])])
  })

  it('is greyed with the reason of that command, as the part “Basic” is', () => {
    allows = false
    draw('factory')
    expect([greyed(), atRest(part(MODES.record.title))]).toEqual([['Basic', MODES.record.title], WHY])
  })

  it('does not run the command of Record where the way to Basic refuses at the press', () => {
    draw('factory')
    const record = vi.spyOn(getCommand(RECORD)!, 'run')
    allows = false
    press(MODES.record.title)
    expect([record.mock.calls.length, now()]).toEqual([0, { interface: 'factory', record: false, lit: ['AI factory'] }])
  })
})

describe('the third part without its command', () => {
  it('never sets the flag by itself: a press leaves Record off', () => {
    draw('basic')
    press(MODES.record.title)
    expect(now()).toEqual({ interface: 'basic', record: false, lit: ['Basic'] })
  })
})
