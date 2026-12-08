// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { tutorial } from '../../tutorials/lessons/firstSteps'
import { NO_TUTORIAL, useTutorial } from '../../tutorials/store'
import type { Place, Task } from '../../tutorials/types'
import { Ring } from './Ring'
import type { PageBox } from './places'

/*
 * The ring's mark for a large target, in a DOM without layout: the task in hand and the box of what it points at
 * are given, and the ring says whether its halo is to reach further. Where the ring stands and what it looks like
 * are measured in the running app.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The box of what the task in hand points at, as the page would measure it. */
const target = vi.hoisted((): { box: PageBox | null } => ({ box: null }))

// The rest of the file is its own: the engine asks it which tab of the side panel a place is in.
vi.mock('./places', async (original) => ({ ...(await original<typeof import('./places')>()), boxOf: () => target.box }))

let host: HTMLDivElement
let root: Root

/** A task that points at this place: the ring reads nothing else of a task. */
const taskAt = (point: Place, at: number): Task => ({ id: `task${at}`, say: '', point, keys: [], done: () => false })

/** The ring once the tutorial's next task is in hand, one that points at this place, round a target of this size. */
function ringAt(point: Place, width: number, height: number): HTMLElement | null {
  target.box = { left: 100, top: 100, right: 100 + width, bottom: 100 + height }
  const before = useTutorial.getState().tutorial?.tasks ?? []
  act(() => useTutorial.setState({ tutorial: { ...tutorial, tasks: [...before, taskAt(point, before.length)] }, phase: 'task', task: before.length }))
  return document.querySelector<HTMLElement>('[data-tutorial-ring]')
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Ring />))
})

afterEach(() => {
  act(() => useTutorial.setState({ ...NO_TUTORIAL }))
  act(() => root.unmount())
  host.remove()
})

describe("the ring's mark of a large target", () => {
  it('is there round a part of the window, whatever its size', () => {
    const ring = ringAt({ region: 'stage' }, 28, 28)

    expect([ring?.hasAttribute('data-shown'), ring?.hasAttribute('data-large')]).toEqual([true, true])
  })

  it.each<[string, Place]>([
    ['a control', { command: 'view.zoomIn' }],
    ['a named place', { place: 'stage.card' }],
    ['a shape', { shape: 'Pack' }],
  ])('is not there round %s, however large it is on the screen', (_, point) => {
    const ring = ringAt(point, 600, 400)

    expect([ring?.hasAttribute('data-shown'), ring?.hasAttribute('data-large')]).toEqual([true, false])
  })

  it('goes with its task: after a part of the window, the ring round a control has none', () => {
    ringAt({ region: 'stage' }, 600, 400)

    expect(ringAt({ command: 'view.zoomIn' }, 600, 400)?.hasAttribute('data-large')).toBe(false)
  })
})

describe('the ring and the chat', () => {
  afterEach(() => act(() => useUI.setState({ sidePanel: 'design' })))

  it('never stands round the side panel while it shows the chat, and stands there again once the task\'s own tab is back', async () => {
    const ring = ringAt({ region: 'side' }, 296, 650)
    expect(ring?.hasAttribute('data-shown')).toBe(true)

    act(() => useUI.setState({ sidePanel: 'agent' }))
    await vi.waitFor(() => expect(ring?.hasAttribute('data-shown')).toBe(false))

    act(() => useUI.setState({ sidePanel: 'design' }))
    await vi.waitFor(() => expect(ring?.hasAttribute('data-shown')).toBe(true))
  })

  it.each<[string, Place]>([
    ['another part of the window', { region: 'stage' }],
    ['a control', { command: 'view.zoomIn' }],
  ])('stands round %s with the chat in front: the chat covers nothing of it', (_, point) => {
    act(() => useUI.setState({ sidePanel: 'agent' }))

    expect(ringAt(point, 28, 28)?.hasAttribute('data-shown')).toBe(true)
  })
})
