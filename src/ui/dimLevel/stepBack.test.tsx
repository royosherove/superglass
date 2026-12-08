// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { getCommand, registerCommands, runCommand } from '../../commands/registry'
import { commandHint, splitDefs } from '../../commands/meta'
import { dimLevel } from '../../factory/dim'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { stepBackCommands } from './commands'
import { stepBackOf } from './stepBack'
import { StepBackRow } from './StepBackRow'
import { TITLES } from './words'

let host: HTMLDivElement
let root: Root
const settings = () => useDoc.getState().doc.settings
const slider = () => host.querySelector<HTMLElement>('[role="slider"]')!
const button = (name: string) => [...host.querySelectorAll<HTMLElement>('button, [role="radio"]')].find((el) => el.textContent === name)!
const key = (el: HTMLElement, name: string) => act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })))
const keyUp = (el: HTMLElement, name: string) => act(() => void el.dispatchEvent(new KeyboardEvent('keyup', { key: name, bubbles: true })))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().setDocument(createDocument('Drawing'))
  registerCommands(splitDefs(stepBackCommands()))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<StepBackRow />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the row "While a step is lit" of the Diagram panel', () => {
  it('says Automatic on a new drawing, with the level the stage reads, and shows no slider', () => {
    expect(host.textContent).toContain('While a step is lit')
    expect(host.textContent).toContain(`Automatic: the rest keeps ${Math.round(dimLevel(settings().background) * 100)}%.`)
    expect(host.querySelector('[role="slider"]')).toBeNull()
    expect(settings().dimLevel).toBeUndefined()
  })

  it('"By hand" brings the slider, which starts where automatic stood, so nothing on the stage jumps; "Automatic" takes the word back', () => {
    act(() => button('By hand').click())
    expect(settings().dimLevel).toBe(0.49)
    expect(host.textContent).toContain('The rest keeps')
    expect(slider().getAttribute('aria-valuenow')).toBe('49')
    act(() => button('Automatic').click())
    expect('dimLevel' in settings()).toBe(false)
    expect(host.querySelector('[role="slider"]')).toBeNull()
  })

  it('the slider moves the level by keys while they are held, the drawing follows at once, and the whole hold is ONE undo step', () => {
    act(() => button('By hand').click())
    const steps = useDoc.getState().past.length
    for (let press = 0; press < 3; press++) key(slider(), 'ArrowRight')
    expect(settings().dimLevel).toBe(0.52)
    keyUp(slider(), 'ArrowRight')
    expect(useDoc.getState().past.length).toBe(steps + 1)
    act(() => useDoc.getState().undo())
    expect(settings().dimLevel).toBe(0.49)
  })
})

describe('the three commands of the list', () => {
  it('say what will happen, and where the level stands now', () => {
    expect(Object.values(TITLES).map((title) => getCommand(stepBackCommands().find((command) => command.title === title)!.id)?.title)).toEqual([
      'Step the rest back automatically while a step is lit',
      'Step the rest back further while a step is lit',
      'Step the rest back less while a step is lit',
    ])
    expect(commandHint('look.stepBack.more')).toBe('Automatic: the rest keeps 49%')
  })

  it('"more" and "less" move the level by ten per cent, one undo step each, and stop at 10% and 90% with a reason', () => {
    act(() => void runCommand('look.stepBack.more'))
    expect(stepBackOf(useDoc.getState().doc)).toEqual({ byHand: true, percent: 39 })
    act(() => void runCommand('look.stepBack.less'))
    expect(settings().dimLevel).toBe(0.49)
    for (let press = 0; press < 9; press++) act(() => void runCommand('look.stepBack.more'))
    expect(settings().dimLevel).toBe(0.1)
    expect(getCommand('look.stepBack.more')?.enabled?.()).toBe(false)
    for (let press = 0; press < 12; press++) act(() => void runCommand('look.stepBack.less'))
    expect(settings().dimLevel).toBe(0.9)
    expect(getCommand('look.stepBack.less')?.enabled?.()).toBe(false)
  })

  it('they are AI factory\'s: in Basic, where nothing steps back, each is greyed and says where it belongs', () => {
    useUI.setState({ appMode: 'basic' })
    expect(['auto', 'more', 'less'].map((way) => getCommand(`look.stepBack.${way}`)?.enabled?.())).toEqual([false, false, false])
    useUI.setState({ appMode: 'factory' })
    expect(getCommand('look.stepBack.auto')?.enabled?.()).toBe(true)
  })

  it('"automatically" is ticked while nothing is set, and takes a set level away', () => {
    expect(getCommand('look.stepBack.auto')?.checked?.()).toBe(true)
    act(() => void runCommand('look.stepBack.less'))
    expect(getCommand('look.stepBack.auto')?.checked?.()).toBe(false)
    act(() => void runCommand('look.stepBack.auto'))
    expect('dimLevel' in settings()).toBe(false)
  })
})
