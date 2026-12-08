// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fillRunning, useRunning } from './running'

/* Whether a tutorial is in hand, as a component reads it: the one hook the card's layer and the Story tab's line share. */

let host: HTMLDivElement
let root: Root
let takeBack: () => void = () => {}

function Says() {
  return <p>{useRunning() ? 'a tutorial runs' : 'none runs'}</p>
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  takeBack()
  host.remove()
})

describe('the hook that says whether a tutorial runs', () => {
  it('says none runs until the engine has answered, and follows the engine from then on', () => {
    act(() => root.render(<Says />))
    expect(host.textContent).toBe('none runs')

    let on = true
    act(() => void (takeBack = fillRunning({ running: () => on })))
    expect(host.textContent).toBe('a tutorial runs')

    // The engine says so whenever its answer may be another: the component draws again without a press.
    on = false
    act(() => takeBack())
    expect(host.textContent).toBe('none runs')
  })
})
