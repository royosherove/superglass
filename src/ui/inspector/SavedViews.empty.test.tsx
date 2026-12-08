// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { SavedViews } from './SavedViews'

/** The list of saved views of a drawing that has none: what it says, over its one button. */

let host: HTMLDivElement
let root: Root

const text = (selector: string) => host.querySelector(selector)?.textContent ?? ''

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().setDocument(createDocument('Views'))
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<SavedViews />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the saved views of a drawing that has none', () => {
  it('an empty list says “Frame the diagram the way you want to show it.” over the button “Save current view”', () => {
    expect(text('.k-empty__title')).toBe('No saved views yet')
    expect(text('.k-empty__hint')).toBe('Frame the diagram the way you want to show it.')
    expect([...host.querySelectorAll('.k-empty__action .k-btn__label')].map((el) => el.textContent)).toEqual(['Save current view'])
  })
})
