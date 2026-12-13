// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NAME } from '../../name.mjs'
import { AppMark } from './AppMark'
import { APP_VERSION } from './appVersion'

/*
 * The app's mark with its name beside it and the app's version under the name, in a page without layout: what
 * they hold and what a screen reader makes of them. Where it stands in the simple UI is held with that UI's top line (../lean/TopLine.test.tsx), when the
 * word gives way with the two sheets (./chromeGivesWay.css.test.ts, ../lean/lean.css.test.ts), and what a window
 * paints in the running app (e2e/app-name.spec.ts).
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
const whole = () => host.firstElementChild!
const word = () => host.querySelector('.chrome-app__name')
const heard = () => host.querySelector('.chrome-app__version')

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<AppMark />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the app’s mark and name', () => {
  it('shows the mark and, after it, the app’s name as a word, read from the declared name; after the picture stands only what a screen reader is told of the version', () => {
    expect([...host.children].map((part) => part.className)).toEqual(['chrome-app', 'chrome-app__version chrome-sr-only'])
    expect([...whole().children].map((part) => part.className)).toEqual(['chrome-mark', 'chrome-app__name'])
    expect([whole().querySelector('.chrome-mark > svg') !== null, word()?.textContent]).toEqual([true, NAME.display])
  })

  it('says the name once to a screen reader: the mark and the word are one picture named by the app’s name, and neither the glyph nor the word is read beside it', () => {
    expect([whole().getAttribute('role'), whole().getAttribute('aria-label')]).toEqual(['img', NAME.display])
    expect([word()?.getAttribute('aria-hidden'), whole().querySelector('svg')?.getAttribute('aria-hidden')]).toEqual(['true', 'true'])
    expect(whole().querySelectorAll('[aria-label], [role], [title]').length).toBe(0)
  })

  it('hands the word the version of package.json, in figures alone, for the sheet to draw under it: the word’s own letters stay the name', () => {
    expect([word()?.getAttribute('data-version'), word()?.textContent, word()?.children.length]).toEqual([APP_VERSION, NAME.display, 0])
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/)
  })

  it('says “Version” and the number once to a screen reader, right after the name: plain text after the picture that is never seen, with no role and no label, and nothing in it', () => {
    expect(whole().nextElementSibling).toBe(heard())
    expect([heard()?.textContent, heard()?.children.length, heard()?.getAttributeNames()]).toEqual([`Version ${APP_VERSION}`, 0, ['class']])
  })

  it('the word is no control: no button, no link, no stop of the Tab key and no tip, and nothing around it is one', () => {
    expect(word()?.textContent).toBe(NAME.display)
    expect(word()?.closest('button, a, label, [tabindex], [title], [role="button"], [role="link"], [data-command]') ?? null).toBeNull()
    expect(host.querySelectorAll('button, a, input, [tabindex], [title], [data-command]').length).toBe(0)
  })
})
