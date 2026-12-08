// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { toasts } from '../../commands/defs/testkit'
import { commandUnavailable, splitDefs } from '../../commands/meta'
import { getCommand, registerCommands, unregisterCommands } from '../../commands/registry'
import { useUI } from '../../store/uiStore'
import { chooseTextSize, resetTextSize, textSizeInUse } from '../settings/textSizeChoices'
import { TEXT_LARGER, TEXT_SMALLER, textSizeCommands } from '../settings/textSizeCommands'
import { TEXT_SIZE_TITLE } from '../settings/TextSizePart'
import { TextSizePair } from './TextSizePair'

/*
 * The pair "A− A+" of the status bar: what each button is called and runs is its command's, read from the
 * registry and never typed here. That it stands in the bar and gives way is the browser's to show
 * (e2e/text-size-fit.spec.ts).
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const DEFS = textSizeCommands(() => true)
const IDS = DEFS.map(({ id }) => id)

let host: HTMLDivElement
let root: Root

const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('button')]
const read = () => buttons().map((button) => ({ said: button.textContent, name: button.getAttribute('aria-label'), greyed: button.getAttribute('aria-disabled') === 'true', disabled: button.disabled }))
const titleOf = (id: string) => getCommand(id)!.title
const press = (at: number) => act(() => buttons()[at].click())

function draw(): void {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(<TextSizePair />))
}

beforeEach(() => {
  resetTextSize()
  useUI.setState({ toasts: [] })
  registerCommands(splitDefs(DEFS))
  draw()
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  unregisterCommands(IDS)
  resetTextSize()
})

describe('the pair “A− A+”', () => {
  it('is one group named as the part of Settings is, the smaller step first, each button by its command', () => {
    const group = host.firstElementChild!
    expect([group.getAttribute('role'), group.getAttribute('aria-label')]).toEqual(['group', TEXT_SIZE_TITLE])
    expect(buttons().map((button) => [button.textContent, button.dataset.command])).toEqual([
      ['A−', TEXT_SMALLER],
      ['A+', TEXT_LARGER],
    ])
  })

  it('at the usual size “A−” is greyed for a person, not disabled for the browser, and says why after its name', () => {
    expect(read()).toEqual([
      { said: 'A−', name: `${titleOf(TEXT_SMALLER)}. ${commandUnavailable(TEXT_SMALLER)}.`, greyed: true, disabled: false },
      { said: 'A+', name: titleOf(TEXT_LARGER), greyed: false, disabled: false },
    ])
  })

  it('a press goes one step and says the size, as the command does', () => {
    press(1)
    expect(textSizeInUse().step).toBe('115')
    expect(toasts()).toEqual(['Interface text: 115%. The drawing keeps its own zoom.'])
    expect(read().map(({ greyed }) => greyed)).toEqual([false, false])
    press(0)
    expect(textSizeInUse().step).toBe('100')
  })

  it('at the largest size “A+” is greyed with its command’s sentence, and a press says it once and changes nothing', () => {
    act(() => chooseTextSize('150'))
    const why = `${commandUnavailable(TEXT_LARGER)}.`
    expect(read()[1]).toEqual({ said: 'A+', name: `${titleOf(TEXT_LARGER)}. ${why}`, greyed: true, disabled: false })
    press(1)
    expect(textSizeInUse().step).toBe('150')
    expect(toasts()).toEqual([why])
  })

  it('follows a size chosen elsewhere, which changes no store: Settings’ own row, another window', () => {
    act(() => chooseTextSize('130'))
    expect(read().map(({ greyed }) => greyed)).toEqual([false, false])
    act(() => resetTextSize())
    expect(read().map(({ greyed }) => greyed)).toEqual([true, false])
  })

  it('has no button while no command is registered', () => {
    act(() => unregisterCommands(IDS))
    expect(buttons()).toEqual([])
  })
})
