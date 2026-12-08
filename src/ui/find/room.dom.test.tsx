// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select, ui } from '../../commands/defs/testkit'
import { useUI } from '../../store/uiStore'
import { closeCard } from '../whatIs/open'
import { OpenCard } from '../whatIs/OpenCard'
import { goToItem } from './go'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
vi.mock('../diagramPicture/usePicture', () => ({ loadPictureMaker: async () => () => null, usePicture: () => null }))

/**
 * A going IN FRONT OF A ROOM, with the open card on the page as the app mounts it (../whatIs/OpenCard.tsx), on
 * the commands' small document: a, b and c on the base layer (Client, Route, Store). The back of a room does
 * not see the hover's ring: the card of the shape gone to says where the app went. Where the card stands is
 * seen where there is a stage (e2e/find-item.spec.ts).
 */

let host: HTMLDivElement
let root: Root

beforeAll(() => registerAllCommands())

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  resetApp()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<OpenCard />))
})

afterEach(() => {
  act(() => {
    closeCard()
    useUI.setState({ presenting: false })
  })
  act(() => root.unmount())
  host.remove()
})

const card = () => document.querySelector<HTMLElement>('[role="dialog"]')
const face = () => card()?.querySelector<HTMLElement>('.whatis-open__card') ?? null

describe('a going while presenting, in AI factory', () => {
  beforeEach(() => {
    act(() => useUI.setState({ presenting: true }))
    act(() => goToItem('c'))
  })

  it('opens the card of the shape gone to, named after it, at the audience’s size', () => {
    expect(card()?.getAttribute('aria-label')).toBe('What Store is')
    expect(face()?.hasAttribute('data-audience')).toBe(true)
    expect(face()?.style.getPropertyValue('--whatis-name')).toMatch(/^\d+px$/)
  })

  it('writes nothing and selects nothing: the card has no door to the explanation and says that Esc closes it', () => {
    expect(ui().selection.nodeIds).toEqual([])
    expect(face()?.querySelector('.whatis__edit')).toBeNull()
    expect(face()?.querySelector('.whatis__keys')?.textContent).toBe('Esc closes')
  })

  it('lets the card and the ring go at the next key, which is the app’s', () => {
    expect(document.activeElement).toBe(face())
    act(() => void face()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })))
    expect(card()).toBeNull()
    expect(ui().hoveredNodeId).toBeNull()
  })
})

describe('a going while nobody presents', () => {
  it('opens no card: the shape is highlighted', () => {
    select(['a'])
    act(() => goToItem('c'))
    expect(card()).toBeNull()
    expect(ui().selection.nodeIds).toEqual(['c'])
  })
})
