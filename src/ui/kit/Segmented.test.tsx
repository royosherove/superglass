// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Segmented } from './index'

/* What a screen reader is told of each option of a segmented control. */

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('Segmented: what a screen reader is told of an option', () => {
  it('is its whole text where the label is a cut beginning of it, its label alone where it has no more, and its title where it shows an icon alone', () => {
    const options = [
      { value: 'cut', label: 'Scale to…', whole: 'Scale to every team', title: 'Scale to every team' },
      { value: 'label', label: 'Pilot', title: 'The second phase' },
      { value: 'icon', icon: <i />, title: 'Flat' },
    ]
    act(() => root.render(<Segmented value="cut" options={options} onChange={() => {}} />))
    const radios = [...host.querySelectorAll('[role="radio"]')]
    expect(radios.map((radio) => radio.getAttribute('aria-label'))).toEqual(['Scale to every team', null, 'Flat'])
    expect(radios.map((radio) => radio.textContent)).toEqual(['Scale to…', 'Pilot', ''])
  })
})

describe('Segmented: a switch that may wrap', () => {
  it('wears the class of the wrap only where it is asked to', () => {
    const options = [
      { value: 'one', label: 'One' },
      { value: 'two', label: 'Two' },
    ]
    const classes = (wrap?: boolean): string[] => {
      act(() => root.render(<Segmented aria-label="Which" value="one" onChange={() => {}} options={options} wrap={wrap} />))
      return (host.querySelector('[role="radiogroup"]')?.className ?? '').split(' ')
    }
    expect(classes(true)).toEqual(['k-seg', 'k-seg--wrap'])
    expect(classes()).toEqual(['k-seg'])
    expect(classes(false)).toEqual(['k-seg'])
  })
})
