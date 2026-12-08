// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { noticeWith, STATUS_LINE, useNoRoomNotice } from './noRoomNotice'

const WORDS = 'No room here for this selection’s tools. To make room, make the window larger.'
let host: HTMLElement
let unmount: () => void

function Line() {
  return createElement('p', null, useNoRoomNotice() ?? 'nothing')
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  act(() => root.render(createElement(Line)))
  unmount = () => act(() => root.unmount())
})

afterEach(() => {
  act(() => STATUS_LINE.takeBack(WORDS))
  unmount()
  host.remove()
})

describe('the sentence of no room in the status line', () => {
  it('stands from the moment it is said until it is taken back, and no longer', () => {
    expect(host.textContent).toBe('nothing')
    act(() => STATUS_LINE.say(WORDS))
    expect(host.textContent).toBe(WORDS)
    act(() => STATUS_LINE.takeBack(WORDS))
    expect(host.textContent).toBe('nothing')
  })

  it('gives way to a notice of what has just happened, and is said again once that has gone', () => {
    expect(noticeWith('Live events are arriving.', WORDS)).toBe('Live events are arriving.')
    expect(noticeWith(null, WORDS)).toBe(WORDS)
    expect(noticeWith(null, null)).toBeNull()
  })

  it('keeps the sentence that is up where another one is taken back', () => {
    act(() => STATUS_LINE.say(WORDS))
    act(() => STATUS_LINE.takeBack('Another sentence.'))
    expect(host.textContent).toBe(WORDS)
  })
})
