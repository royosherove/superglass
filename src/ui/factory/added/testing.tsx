import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from 'vitest'
import { CLASSIC_THEME } from '../../../art/registry'
import type { Extension } from '../../../extend/format'
import { checkViewContent } from '../../../extend/view/check'
import { costsExtension } from '../../../extend/view/testing'
import { REDO_DELAY, useRun } from '../../../factory'
import { loadSample } from '../../../samples'
import { useDoc } from '../../../store/docStore'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
import type { AnyView } from '../../../store/uiStore'
import { factoryViewParts } from '../slots'
import { take } from './index'
import { forgetLooks } from './look'
import { useAdded } from './store'

/**
 * For the tests of the host of described views (this folder's): the example "Costs" as the door hands it to a
 * taker, the example drawing on the stage with the run of its load worked out, a view taken in for one test, and
 * a page to draw a view's parts into. The registries and the stores are the real ones.
 */

export const COSTS = 'x-costs' as AnyView

/** An extension as the door hands it to a taker: checked content, the plain stamps. */
export function extensionOf(file: { id: string; name: string; about: string; content: unknown }, more: Partial<Extension> = {}): Extension {
  const problems: string[] = []
  const content = checkViewContent(file.content, problems)
  if (content === null) throw new Error(problems.join(' '))
  return { format: 'superglass-extension', version: 1, id: file.id, kind: 'view', contract: 1, name: file.name, about: file.about, by: 'person', made: '', changed: '', accepted: true, on: true, content, ...more }
}

/** The shipped example "Costs" as an extension, its content changed by `content` where one is given. */
export function costs(content?: (was: Record<string, unknown>) => unknown, more: Partial<Extension> = {}): Extension {
  const file = costsExtension()
  return extensionOf(content ? { ...file, content: content(file.content as Record<string, unknown>) } : file, more)
}

/** The words of an element as a person reads them. */
export const words = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()

/** The page the tests draw into: one element for a file, in the document while a test runs and emptied after it. */
export const host = document.createElement('div')
let root: Root
const initialRun = useRun.getState()
const taken: Array<() => void> = []

/** Waits, on the fake clock, until the run on the stage is worked out. */
export function settle(): void {
  for (let i = 0; i < 400 && useRun.getState().status !== 'ready'; i++) act(() => void vi.advanceTimersByTime(REDO_DELAY + 50))
  expect(useRun.getState().status).toBe('ready')
}

/** Puts an example on the stage with the run of its load worked out. */
export function stage(sample = 'ticket-to-pull-request'): void {
  act(() => {
    const doc = loadSample(sample, CLASSIC_THEME)
    if (!doc) throw new Error('The example did not load')
    useDoc.getState().setDocument(doc)
    useRun.getState().setMotion('time')
    useRun.getState().wantPart('load')
    useRun.getState().rerun()
  })
  settle()
}

/** Takes a view in for the test, and gives it back when the test ends. */
export function takeIn(extension: Extension): ReturnType<typeof take> {
  const one = take(extension)
  taken.push(() => one.giveBack())
  return one
}

/** Draws one of a view's parts into the page. */
export function draw(part: 'Card' | 'Dock' | 'Panel', view: AnyView = COSTS): void {
  const Part = factoryViewParts(view)[part]
  if (!Part) throw new Error(`The view has no ${part}`)
  act(() => root.render(createElement(Part)))
}

/**
 * What every test of the host starts on and leaves behind: a fake clock, nothing remembered in the browser, Build
 * open in AI factory, no run, an empty page; after it every view the test took in is given back and no look is on.
 * Called once at the head of a test file.
 */
export function onTheHostsStage(): void {
  let stopSync: () => void
  beforeAll(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    stopSync = startStoreSync()
  })
  afterAll(() => {
    stopSync()
  })

  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    useAdded.setState({ views: {} })
    useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, exporting: false, selection: { nodeIds: [], edgeIds: [] }, toasts: [] })
    useRun.setState(initialRun, true)
    document.body.append(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    for (const giveBack of taken.splice(0).reverse()) giveBack()
    forgetLooks()
    vi.useRealTimers()
  })
}
