// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/*
 * How the Library groups its shapes, by pack or by category: a person's own choice, kept in this browser under
 * one key. The file reads the key as it loads, so each case loads it anew over what the browser keeps.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEY = 'superglass.shapeGrouping'

async function loaded(kept?: string) {
  if (kept !== undefined) localStorage.setItem(KEY, kept)
  vi.resetModules()
  return import('./shapeGrouping')
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  window.history.replaceState(null, '', '/')
  document.body.replaceChildren()
})

describe('how the Library groups its shapes', () => {
  it('is by pack where this browser keeps nothing or a word that is neither, and by category where it keeps `category`', async () => {
    expect((await loaded()).shapeGrouping()).toBe('pack')
    for (const [word, grouping] of [['category', 'category'], ['pack', 'pack'], ['Categories', 'pack'], ['family', 'pack'], ['', 'pack']] as const) {
      expect((await loaded(word)).shapeGrouping(), word).toBe(grouping)
    }
  })

  it('keeps a choice under one key of this browser and draws again whoever shows it', async () => {
    const { chooseShapeGrouping, shapeGrouping, useShapeGrouping } = await loaded()
    const drawn: string[] = []
    const Reader = () => {
      drawn.push(useShapeGrouping())
      return null
    }
    const root = createRoot(document.body.appendChild(document.createElement('div')))
    act(() => root.render(createElement(Reader)))
    act(() => chooseShapeGrouping('category'))
    expect([shapeGrouping(), localStorage.getItem(KEY)]).toEqual(['category', 'category'])
    act(() => chooseShapeGrouping('pack'))
    expect([shapeGrouping(), localStorage.getItem(KEY)]).toEqual(['pack', 'pack'])
    expect(drawn).toEqual(['pack', 'category', 'pack'])
    act(() => root.unmount())
    // A page that loads after the choice begins with it.
    expect((await loaded('category')).shapeGrouping()).toBe('category')
  })

  it('begins by pack in a practice session of a tutorial, whatever the browser keeps, and writes nothing', async () => {
    const { shapeGrouping } = await loaded('category')
    const { beginPractice, leavePracticePage, runPractice } = await import('../persistence/practice')
    expect(shapeGrouping()).toBe('category')
    window.history.replaceState(null, '', '/?tutorial=first-steps')
    expect(beginPractice()).not.toBeNull()
    const end = runPractice()
    expect(shapeGrouping()).toBe('pack')
    end()
    leavePracticePage()
    expect(localStorage.getItem(KEY)).toBe('category')
  })
})
