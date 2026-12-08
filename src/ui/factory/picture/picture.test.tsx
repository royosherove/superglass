// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../../../model/defaults'
import { notMeantToRun } from '../../../model/notMeantToRun'
import { useDoc } from '../../../store/docStore'
import { RestCard } from './RestCard'
import { RestChip } from './RestChip'
import { RunsSwitch } from './RunsSwitch'
import { CARD_TITLE, CHIP, RUN_IT, SWITCH, SWITCH_OFF, SWITCH_ON } from './words'

/**
 * The mark "not meant to run as a factory" in the window, in a DOM without layout: the Design tab's switch
 * writes it and takes it off (one Undo step each), the strip's chip is there only while it stands, and the
 * card's button takes it off. How they look is seen in the running app.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root

const marked = (): boolean => notMeantToRun(useDoc.getState().doc)
const chip = () => document.querySelector<HTMLElement>('[data-testid="factory-rest-chip"]')
const toggle = () => document.querySelector<HTMLInputElement>('[data-testid="factory-runs"] input')!
const press = (el: HTMLElement) => act(() => el.click())

beforeEach(() => {
  useDoc.getState().setDocument(createDocument('A drawing'))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root.render(
      <>
        <RestChip />
        <RunsSwitch />
        <RestCard />
      </>,
    ),
  )
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('a drawing marked as not meant to run as a factory, in the window', () => {
  it('the switch says what each state means, writes the mark and takes it off, and the chip is there only while it stands', () => {
    expect(toggle().checked).toBe(true)
    expect(host.textContent).toContain(SWITCH)
    expect(host.textContent).toContain(SWITCH_ON)
    expect(chip()).toBeNull()

    press(toggle())
    expect(marked()).toBe(true)
    expect(toggle().checked).toBe(false)
    expect(host.textContent).toContain(SWITCH_OFF)
    expect(chip()?.textContent).toBe(CHIP)

    press(toggle())
    expect(marked()).toBe(false)
    expect(useDoc.getState().doc.factory).not.toHaveProperty('picture')
    expect(chip()).toBeNull()
  })

  it('each turn is one Undo step', () => {
    press(toggle())
    act(() => useDoc.getState().undo())
    expect(marked()).toBe(false)
    act(() => useDoc.getState().redo())
    expect(marked()).toBe(true)
  })

  it('the card says why the view rests, and its button takes the mark off', () => {
    press(toggle())
    const card = document.querySelector<HTMLElement>('[data-testid="factory-rest"]')!
    expect(card.textContent).toContain(CARD_TITLE)
    const run = document.querySelector<HTMLButtonElement>('[data-testid="factory-rest-run"]')!
    expect(run.textContent).toBe(RUN_IT)
    press(run)
    expect(marked()).toBe(false)
  })
})
