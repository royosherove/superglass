// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../../../model/defaults'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { FactoryView } from '../../../store/uiStore'
import { FactoryStrip } from '../FactoryStrip'
import { registerFactoryView } from '../slots'
import { StageCard } from '../StageCard'
import { ViewPanel } from '../ViewPanel'

/**
 * The views that work a run out show their own panel and their own card, in a DOM without layout. How they look
 * is seen in the running app.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The views that work a run out, each with a panel and a card of its own. */
const VIEWS: FactoryView[] = ['simulate', 'bottleneck', 'observe']

let host: HTMLDivElement
let root: Root
let takeBack: Array<() => void> = []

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

describe('a drawing in the window', () => {
  it.each(VIEWS)('%s shows its own panel and its own card on the stage', (view) => {
    act(() => useUI.setState({ factoryView: view }))
    const shown = () => [said('view-panel'), said('stage-card')]
    const before = shown()
    expect(before).toEqual([`The panel of ${view}`, `The card of ${view}`])
  })
})
