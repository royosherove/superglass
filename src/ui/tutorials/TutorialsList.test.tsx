// @vitest-environment jsdom
import { act, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useKeeping } from '../../persistence/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { listOrder } from '../../tutorials/doors'
import { TUTORIALS_KEY } from '../../tutorials/progress'
import { tutorialCommands } from './commands'
import TutorialsList from './TutorialsList'

/*
 * The list of tutorials: a row a tutorial, each a real link to its practice session; beside a person's drawing the
 * link opens a tab of its own, in a tab that holds nothing of a person's it opens in that tab.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../../persistence/practice', () => ({ practiceAsked: () => null, inPractice: () => false, putPractice: () => false }))

let host: HTMLDivElement
let root: Root
/** The rows that were brought into sight, in order: a page without layout scrolls nothing, so the asking is what is held. */
let broughtIntoSight: Array<string | undefined> = []

const rows = () => [...document.querySelectorAll<HTMLAnchorElement>('[data-testid="tutorial-list"] a')]
const open = (): void => act(() => useUI.setState({ dialog: 'tutorials' }))

beforeEach(() => {
  broughtIntoSight = []
  // As a browser answers it: with a promise, which an effect must not hand on as its own answer.
  Element.prototype.scrollIntoView = function (this: HTMLElement) {
    broughtIntoSight.push(this.dataset.tutorial)
    return Promise.resolve() as unknown as void
  }
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
  // A person's own drawing, as this browser kept it.
  useKeeping.setState({ restored: true, firstRunSample: null, nothingToBringBack: false, browserCopy: 'kept', fileName: null })
  useDoc.setState({ past: [], future: [], dirty: false })
  useUI.setState({ dialog: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<TutorialsList />))
})

afterEach(() => {
  act(() => useUI.setState({ dialog: null }))
  act(() => root.unmount())
  host.remove()
})

describe('the list of tutorials', () => {
  it('opens at the row a command asked for, also where it is drawn twice as it opens (as the app draws in development), and not again the next time', () => {
    // The app draws inside StrictMode: every component is drawn twice as it mounts.
    act(() => root.unmount())
    root = createRoot(host)
    act(() =>
      root.render(
        <StrictMode>
          <TutorialsList />
        </StrictMode>,
      ),
    )
    const highlighted = () => rows().filter((row) => row.hasAttribute('data-autofocus')).map((row) => row.dataset.tutorial)
    // Nobody pressed anything (a script ran the tutorial's own command): the list, at that tutorial's row.
    act(() => tutorialCommands().find((one) => one.id === 'help.tutorial.scenarios')!.run())
    expect(useUI.getState().dialog).toBe('tutorials')
    expect(highlighted()).toEqual(['scenarios'])
    // Closed and opened again by its own key: where it always starts, on the first that is not finished.
    act(() => useUI.setState({ dialog: null }))
    open()
    expect(highlighted()).toEqual(['firstSteps'])
  })

  it('shows nothing until it is asked for', () => {
    expect(rows()).toEqual([])
    open()
    expect(rows().length).toBeGreaterThan(0)
  })

  it('says that a tutorial runs on a practice drawing, and has a row a tutorial: its title and what the person will have done', () => {
    open()
    expect(document.body.textContent).toContain('Each tutorial runs on a practice drawing. Your own drawing is not touched.')
    const first = rows()[0]
    expect(first.dataset.tutorial).toBe('firstSteps')
    expect(first.querySelector('.tutorial-list__title')?.textContent).toBe('First steps')
    expect(first.querySelector('.tutorial-list__about')?.textContent).toBe('You join a new shape to another, name it and watch work travel through them.')
    expect(first.querySelector('.tutorial-list__left')?.textContent).toBe('')
    expect(first.querySelector('svg')).toBeNull()
  })

  it('makes every row a real link that opens a tab of its own beside a person\'s drawing', () => {
    open()
    for (const row of rows()) {
      expect(row.getAttribute('href')).toBe(`${window.location.origin}/?tutorial=${row.dataset.tutorial}`)
      expect(row.getAttribute('target')).toBe('_blank')
      expect(row.getAttribute('rel')).toBe('noopener')
    }
  })

  it('opens in this tab where the tab holds nothing of a person\'s', () => {
    useKeeping.setState({ restored: false, firstRunSample: 'agent-platform-2027', nothingToBringBack: true })
    open()
    for (const row of rows()) expect(row.hasAttribute('target')).toBe(false)
  })

  it('says where a tutorial was left and which are finished, and starts the highlight on the one left last', () => {
    window.localStorage.setItem(TUTORIALS_KEY, JSON.stringify({ v: 1, offered: false, done: [], left: { firstSteps: 4 }, last: 'firstSteps' }))
    open()
    expect(rows()[0].querySelector('.tutorial-list__left')?.textContent).toBe('Left at 4 of 9')
    expect(rows()[0].hasAttribute('data-autofocus')).toBe(true)
    act(() => useUI.setState({ dialog: null }))
    window.localStorage.setItem(TUTORIALS_KEY, JSON.stringify({ v: 1, offered: false, done: ['firstSteps'], left: {}, last: 'firstSteps' }))
    open()
    expect(rows()[0].querySelector('.tutorial-list__left')?.textContent).toBe('')
    expect(rows()[0].querySelector('svg')).not.toBeNull()
    expect(rows()[0].textContent).toContain('finished')
  })

  it('brings the row the keyboard is put on into sight as it opens: a row below the fold of a low window is never where the keyboard stands unseen', () => {
    window.localStorage.setItem(TUTORIALS_KEY, JSON.stringify({ v: 1, offered: false, done: [], left: { factoryByKeys: 3 }, last: 'factoryByKeys' }))
    open()

    expect([document.activeElement?.getAttribute('data-tutorial'), broughtIntoSight]).toEqual(['factoryByKeys', ['factoryByKeys']])
  })

  it('lists the open view\'s tutorials first, each part in the table\'s order; in Basic and for a view with none, the table\'s order', () => {
    const table = [{ id: 'a' }, { id: 'b', view: 'story' }, { id: 'c', view: 'bottleneck' }, { id: 'd', view: 'story' }]
    const ids = (view: string | null) => listOrder(table, view).map((row) => row.id)
    expect(ids('story')).toEqual(['b', 'd', 'a', 'c'])
    expect(ids('bottleneck')).toEqual(['c', 'a', 'b', 'd'])
    expect(ids('build')).toEqual(['a', 'b', 'c', 'd'])
    expect(ids(null)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('shows nothing finished over a memory that is broken', () => {
    window.localStorage.setItem(TUTORIALS_KEY, '{"v":1,"done":')
    open()
    expect(rows()[0].querySelector('svg')).toBeNull()
    expect(rows()[0].querySelector('.tutorial-list__left')?.textContent).toBe('')
  })
})
