// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NO_AMOUNT } from '../../commands/defs/sankeyWords'
import { budget } from '../../model/testing/sankeys'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { EditingTarget } from '../../store/uiStore'
import { amountTyped } from './amountField'
import { runEditorSession } from './editorSession'

const store = () => useDoc.getState()
const SALARY = 'e-Salary-Budget'
const TARGET: EditingTarget = { type: 'amount', id: SALARY }
const amount = (): unknown => store().doc.edges[SALARY].value

let end = () => {}
let input: HTMLTextAreaElement
let says: HTMLElement

/** Opens the amount of the budget's first band as LabelEditor does: the field holds the number, and the place for why a text was not taken stands in its box. */
beforeEach(() => {
  store().setDocument(budget())
  const box = document.createElement('div')
  input = document.createElement('textarea')
  input.value = amountTyped(SALARY)!
  says = document.createElement('p')
  says.className = 'so-editor__says'
  box.append(input, says)
  document.body.append(box)
  useUI.setState({ editing: TARGET, exporting: false, diagramTransition: null, tool: 'select', placing: null })
  const stop = runEditorSession(TARGET, box, input)
  end = () => {
    stop()
    box.remove()
  }
})

afterEach(() => {
  end()
  useUI.setState({ editing: null })
})

function type(text: string): void {
  input.value = text
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  input.dispatchEvent(event)
  return event
}

const open = (): boolean => useUI.getState().editing !== null

describe('the amount of a band typed in the field in place', () => {
  it('opens with the number whole selected', () => {
    expect(input.value).toBe('80')
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 2])
    expect(document.activeElement).toBe(input)
  })

  it('Enter writes the number as one undo step and closes the field', () => {
    const steps = store().past.length
    type('40')
    press('Enter')
    expect(amount()).toBe(40)
    expect(store().past.length).toBe(steps + 1)
    expect(open()).toBe(false)
    store().undo()
    expect(amount()).toBe(80)
  })

  it.each(['45.5', '1.2M', '$45'])('reads %j', (typed) => {
    type(typed)
    press('Enter')
    expect(amount()).toBe({ '45.5': 45.5, '1.2M': 1_200_000, '$45': 45 }[typed])
  })

  it.each(['Enter', 'Tab'])('%s on a text that is no amount keeps the field open, says why under it and writes nothing', (key) => {
    const steps = store().past.length
    type('a lot')
    const event = press(key)
    expect(open()).toBe(true)
    expect(says.textContent).toBe(NO_AMOUNT)
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(event.defaultPrevented).toBe(true)
    expect([amount(), store().past.length]).toEqual([80, steps])
  })

  it('the sentence goes when the text is typed on, and the number that follows is taken', () => {
    type('')
    press('Enter')
    expect(says.textContent).toBe(NO_AMOUNT)
    type('4')
    expect(says.textContent).toBe('')
    expect(input.hasAttribute('aria-invalid')).toBe(false)
    press('Enter')
    expect([amount(), open()]).toEqual([4, false])
  })

  it('Escape changes nothing, whatever stands in the field', () => {
    const steps = store().past.length
    for (const typed of ['40', 'a lot']) {
      useUI.setState({ editing: TARGET })
      type(typed)
      press('Escape')
      expect([amount(), store().past.length, open()], typed).toEqual([80, steps, false])
    }
  })

  it('Enter with Shift ends the field as Enter does: an amount has no second line', () => {
    type('40')
    expect(press('Enter', { shiftKey: true }).defaultPrevented).toBe(true)
    expect([amount(), open()]).toEqual([40, false])
  })

  it('Enter in the field as it opened writes no step', () => {
    const steps = store().past.length
    press('Enter')
    expect([amount(), store().past.length, open()]).toEqual([80, steps, false])
  })

  it.each([
    ['Enter', () => void press('Enter')],
    ['Escape', () => void press('Escape')],
    ['a press elsewhere', () => void document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))],
  ])('an amount that is given to the band while its field is open stays on %s with nothing typed, and no step is written', (_, leave) => {
    store().updateEdge(SALARY, { value: 55 })
    const steps = store().past.length
    leave()
    expect(amount()).toBe(55)
    expect(store().past.length).toBe(steps)
  })

  it('a press elsewhere takes a number and leaves a text that is none', () => {
    type('40')
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    expect(amount()).toBe(40)
  })

  it('half a number is not kept in the drawing while the typing rests', async () => {
    type('4')
    document.dispatchEvent(new Event('pagehide'))
    window.dispatchEvent(new Event('pagehide'))
    expect(amount()).toBe(80)
  })
})
