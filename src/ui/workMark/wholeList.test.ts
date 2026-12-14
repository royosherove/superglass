// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/*
 * Whether the list of colours of the data flow is whole: a person's own choice, kept in this browser under one
 * key. The file reads the key as it loads, so each case loads it anew over what the browser keeps.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEY = 'superglass.flowList'

async function loaded(kept?: string) {
  if (kept !== undefined) localStorage.setItem(KEY, kept)
  vi.resetModules()
  return import('./wholeList')
}

/** What a component that shows the choice drew, each time it was drawn. */
async function shown(kept?: string) {
  const { keepListWhole, useListWhole } = await loaded(kept)
  const drawn: boolean[] = []
  const Reader = () => {
    drawn.push(useListWhole())
    return null
  }
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => root.render(createElement(Reader)))
  return { drawn, keep: (whole: boolean) => act(() => keepListWhole(whole)), unmount: () => act(() => root.unmount()) }
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  window.history.replaceState(null, '', '/')
  document.body.replaceChildren()
})

describe('whether the list of colours of the data flow is whole', () => {
  it('is folded where this browser keeps nothing or another word, and whole where it keeps `whole`', async () => {
    for (const [word, whole] of [[undefined, false], ['whole', true], ['Whole', false], ['on', false], ['', false]] as const) {
      localStorage.clear()
      const { drawn, unmount } = await shown(word)
      expect(drawn, String(word)).toEqual([whole])
      unmount()
    }
  })

  it('keeps the whole list under one key of this browser, keeps nothing once the list is folded, and draws again whoever shows it', async () => {
    const { drawn, keep, unmount } = await shown()
    keep(true)
    expect(localStorage.getItem(KEY)).toBe('whole')
    expect(Object.keys(localStorage)).toEqual([KEY])
    keep(false)
    expect(Object.keys(localStorage)).toEqual([])
    expect(drawn).toEqual([false, true, false])
    unmount()
  })

  it('is whole in a page that loads after the choice, and keeps nothing in what one tab remembers', async () => {
    const first = await shown()
    first.keep(true)
    first.unmount()
    const second = await shown()
    expect(second.drawn).toEqual([true])
    expect(sessionStorage.length).toBe(0)
    second.unmount()
  })

  it('begins folded in a practice session of a tutorial, whatever the browser keeps, and writes nothing', async () => {
    const { drawn, unmount } = await shown('whole')
    const { beginPractice, leavePracticePage, runPractice } = await import('../../persistence/practice')
    expect(drawn).toEqual([true])
    window.history.replaceState(null, '', '/?tutorial=first-steps')
    expect(beginPractice()).not.toBeNull()
    let end = () => {}
    act(() => void (end = runPractice()))
    expect(drawn.at(-1)).toBe(false)
    end()
    leavePracticePage()
    expect(localStorage.getItem(KEY)).toBe('whole')
    unmount()
  })
})
