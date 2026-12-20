// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../../../model/defaults'
import { madeToSayWork } from '../../../model/testing/madeToSayWork'
import { notMeantToRun } from '../../../model/notMeantToRun'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { FactoryView } from '../../../store/uiStore'
import { FactoryStrip } from '../FactoryStrip'
import { registerFactoryView } from '../slots'
import { StageCard } from '../StageCard'
import { ViewPanel } from '../ViewPanel'

/**
 * The mark `factory.picture` in the window, in a DOM without layout: the strip says nothing of it, the views
 * that work a run out show their own panel and their own card with it as without it, and each turn of the mark
 * is one Undo step. How they look is seen in the running app.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The views that work a run out, each with a panel and a card of its own. */
const VIEWS: FactoryView[] = ['simulate', 'bottleneck', 'observe']

let host: HTMLDivElement
let root: Root
let takeBack: Array<() => void> = []

const marked = (): boolean => notMeantToRun(useDoc.getState().doc)
const mark = (on: boolean) => act(() => useDoc.getState().updateFactory({ picture: on }))
/** What the strip under the top bar says, word for word. */
const strip = () => document.querySelector<HTMLElement>('[data-testid="factory-strip"]')!.textContent
const said = (testid: string) => document.querySelector<HTMLElement>(`[data-testid="${testid}"]`)?.textContent ?? null

beforeEach(() => {
  useDoc.getState().setDocument(createDocument('A drawing'))
  takeBack = VIEWS.map((view) => registerFactoryView(view, { Panel: () => <p>{`The panel of ${view}`}</p>, Card: () => <p>{`The card of ${view}`}</p> }))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root.render(
      <>
        <FactoryStrip />
        <StageCard />
        <ViewPanel />
      </>,
    ),
  )
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  for (const take of takeBack) take()
  useUI.setState({ factoryView: 'build', toasts: [] })
})

describe('a drawing with the mark `factory.picture`, in the window', () => {
  it('the strip says the same words with the mark as without it', () => {
    const before = strip()
    mark(true)
    expect(marked()).toBe(true)
    expect(strip()).toBe(before)
    mark(false)
    expect(useDoc.getState().doc.factory).not.toHaveProperty('picture')
    expect(strip()).toBe(before)
  })

  it('each turn of the key of an older file is one Undo step', () => {
    const stored = (): boolean => useDoc.getState().doc.factory?.picture === true
    // On a drawing that says work: where nothing says work the findings are not listed already, and nothing is turned.
    act(() => useDoc.getState().setDocument(madeToSayWork(createDocument('A drawing that says work'))))
    mark(true)
    expect(stored()).toBe(true)
    act(() => useDoc.getState().undo())
    expect(stored()).toBe(false)
    act(() => useDoc.getState().redo())
    expect(stored()).toBe(true)
  })

  it.each(VIEWS)('%s shows its own panel and its own card on the stage, with the mark as without it', (view) => {
    act(() => useUI.setState({ factoryView: view }))
    const shown = () => [said('view-panel'), said('stage-card')]
    const before = shown()
    expect(before).toEqual([`The panel of ${view}`, `The card of ${view}`])
    mark(true)
    expect(shown()).toEqual(before)
  })
})
