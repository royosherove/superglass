// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toasts } from '../../commands/defs/testkit'
import { splitDefs } from '../../commands/meta'
import { getCommand, registerCommands, unregisterCommands } from '../../commands/registry'
import { SHELL_FULL, SHELL_LEAN, shellSwitchCommands } from '../../commands/shellSwitch'
import { TO_CLASSIC, TO_CLASSIC_SAYS, TO_CLASSIC_SHORT, TO_SIMPLE, TO_SIMPLE_SAYS, TO_SIMPLE_SHORT, TUTORIAL_IS_CLASSIC } from '../../factory/words/shellSwitch'
import { leanInUse, startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { leanGivesDocksBack } from '../factory/leanDocks'
import { leanGivesSidePanelBack } from '../sidePanel/away'
import { SWITCH, SWITCH_WORDS } from './pairFit'
import { ShellSwitch } from './ShellSwitch'

/*
 * The status bar's switch between the classic UI and the simple one (UI-v2): one button that names where a press
 * goes. What it is called and runs is its command's, read from the registry; its words are read from their one
 * file. Where it stands in the bar and when it gives way is the browser's to show (e2e/lean-switch.spec.ts).
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const session = vi.hoisted(() => ({ practice: false }))
vi.mock('../../persistence/practice', async (original) => ({ ...(await original<typeof import('../../persistence/practice')>()), inPractice: () => session.practice }))

const IDS = [SHELL_LEAN, SHELL_FULL]

let host: HTMLDivElement
let root: Root

const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('button')]
const titleOf = (id: string) => getCommand(id)!.title
/** A press of the pointer: `presses` is 1, or 2 for the second press of a double press. */
const press = (button: Element, presses = 1) => act(() => void button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: presses })))
/** What the button says at a rest of the pointer. */
function atRest(button: Element): string | null {
  act(() => void button.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
  act(() => void vi.advanceTimersByTime(1000))
  const says = document.querySelector('[role="tooltip"]')?.textContent ?? null
  act(() => void button.dispatchEvent(new MouseEvent('pointerout', { bubbles: true })))
  return says
}
/** The short words that the button carries for a bar that is short of room, and the whole ones inside the same span. */
const carried = (button: HTMLButtonElement) => [button.querySelector(`.${SWITCH_WORDS.both}`)?.getAttribute('data-short'), button.querySelector(`.${SWITCH_WORDS.both} > .${SWITCH_WORDS.whole}`)?.textContent]
const read = (button: HTMLButtonElement) => ({ said: button.textContent, command: button.dataset.command, name: button.getAttribute('aria-label'), greyed: button.getAttribute('aria-disabled') === 'true', disabled: button.disabled })

function draw(): void {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(<ShellSwitch />))
}

beforeEach(() => {
  vi.useFakeTimers()
  session.practice = false
  localStorage.clear()
  startShell(null)
  // A case may leave the simple UI in use: what it holds of the classic UI's room is given back, so that no case meets another's.
  leanGivesSidePanelBack()
  leanGivesDocksBack()
  useUI.setState({ toasts: [] })
  registerCommands(splitDefs(shellSwitchCommands()))
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  unregisterCommands(IDS)
  vi.useRealTimers()
})

describe('the status bar’s switch between the classic UI and the simple one', () => {
  it('in the advanced UI is one small outlined button that reads the title of the command that goes to the simple UI, which is its name too, and carries its short words for a bar that is short of room', () => {
    draw()
    const [button, ...more] = buttons()
    expect(more).toEqual([])
    expect(read(button)).toEqual({ said: TO_SIMPLE, command: SHELL_LEAN, name: titleOf(SHELL_LEAN), greyed: false, disabled: false })
    expect([TO_SIMPLE, ...carried(button)]).toEqual([titleOf(SHELL_LEAN), TO_SIMPLE_SHORT, titleOf(SHELL_LEAN)])
    expect([button.classList.contains(SWITCH), button.classList.contains('k-btn--sm'), button.classList.contains('k-btn--ghost')]).toEqual([true, true, false])
    expect(atRest(button)).toBe(TO_SIMPLE_SAYS)
  })

  it('a press switches, and the same element then reads the title of the command that goes back and carries its short words', () => {
    draw()
    const [button] = buttons()
    press(button)
    expect(leanInUse()).toBe(true)
    expect(buttons()).toEqual([button])
    expect(read(button)).toEqual({ said: TO_CLASSIC, command: SHELL_FULL, name: titleOf(SHELL_FULL), greyed: false, disabled: false })
    expect(carried(button)).toEqual([TO_CLASSIC_SHORT, titleOf(SHELL_FULL)])
    expect(atRest(button)).toBe(TO_CLASSIC_SAYS)
    press(button)
    expect([leanInUse(), read(button).said]).toEqual([false, TO_SIMPLE])
  })

  it('in a tutorial stands greyed for a person, not disabled for the browser, and says why after its name; a press says the reason once and changes nothing', () => {
    session.practice = true
    draw()
    const [button] = buttons()
    const why = `${titleOf(SHELL_LEAN)}. ${TUTORIAL_IS_CLASSIC}.`
    expect(read(button)).toEqual({ said: TO_SIMPLE, command: SHELL_LEAN, name: why, greyed: true, disabled: false })
    expect(atRest(button)).toBe(why)
    press(button)
    press(button)
    expect([leanInUse(), toasts()]).toEqual([false, [`${TUTORIAL_IS_CLASSIC}.`]])
  })

  it('takes a double press as one switch: its second press does nothing', () => {
    draw()
    const [button] = buttons()
    press(button, 1)
    press(button, 2)
    expect([leanInUse(), read(button).said]).toEqual([true, TO_CLASSIC])
  })

  it('has no button while no command is registered', () => {
    unregisterCommands(IDS)
    draw()
    expect(buttons()).toEqual([])
  })

  /** The status bar's cell as the app's shell draws it: one bar or the other, each with a switch of its own. */
  function Cell({ foot }: { foot: boolean }) {
    return foot ? (
      <footer>
        <ShellSwitch />
      </footer>
    ) : (
      <div>
        <ShellSwitch />
      </div>
    )
  }
  const drawCell = (foot: boolean) => act(() => root.render(<Cell foot={foot} />))

  it('keeps the keyboard when the other bar draws it: the switch that comes in the drawing in which the focused one left has the keyboard, there and back', () => {
    draw()
    drawCell(false)
    const [classic] = buttons()
    classic.focus()
    expect(document.activeElement).toBe(classic)
    drawCell(true)
    const [foot] = buttons()
    expect([foot === classic, classic.isConnected, document.activeElement === foot]).toEqual([false, false, true])
    drawCell(false)
    const [back] = buttons()
    expect([back === foot, foot.isConnected, document.activeElement === back]).toEqual([false, false, true])
  })

  it('takes no keyboard that was not on it: not while the keyboard is elsewhere, and not after the drawing in which the focused one left', async () => {
    draw()
    drawCell(false)
    drawCell(true)
    expect(document.activeElement).toBe(document.body)
    buttons()[0].focus()
    act(() => root.render(null))
    await Promise.resolve()
    drawCell(false)
    expect(document.activeElement).toBe(document.body)
  })
})
