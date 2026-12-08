// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../../model/defaults'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { between, onStage } from '../../ui/lineCard/testing/lines'
import { lineCardWanted } from '../../ui/whatIs/wanted'
import { EndMarks } from './EndMarks'
import type { SeenMark } from './markLayout'

/**
 * What the canvas says in its own tooltip of an end that leads into a diagram inside ("Goes in at PR event,
 * inside CI pipeline."), and where it keeps silent: beside the card of that connector, whose tile says the same
 * words (the browser's tooltip and the card stood at once). The real listener on a canvas
 * with no stage behind it: WHICH marks lie under the pointer is the layout's to say (./markLayout.test.ts) and
 * is given here by each case.
 */

/** The canvas the marks are drawn for, and the marks the stage last drew under the pointer. */
const scene = vi.hoisted(() => ({ canvas: document.createElement('canvas'), under: [] as SeenMark[] }))

vi.mock('@react-three/fiber', () => ({
  useThree: (pick: (three: { gl: { domElement: HTMLCanvasElement }; invalidate: () => void }) => unknown) => pick({ gl: { domElement: scene.canvas }, invalidate: () => {} }),
  useFrame: () => {},
}))
vi.mock('./markLayout', async (original) => ({ ...(await original<typeof import('./markLayout')>()), marksUnder: () => scene.under }))
vi.mock('../../ui/whatIs/wanted', async (original) => {
  const { lineCardWanted } = await original<typeof import('../../ui/whatIs/wanted')>()
  return { lineCardWanted: vi.fn(lineCardWanted) }
})

const WORDS = 'Goes in at PR event, inside CI pipeline.'
/** The mark at the end `end` of `connector`, as the stage notes one it drew. */
const markAt = (connector: string, end: 'source' | 'target', words = WORDS): SeenMark => ({ key: `${connector}.${end}`, words, x: 0, y: 0, tipX: 0, tipY: 0, backX: 0, backY: 0 })
/** The pointer moves over the canvas with no button down, onto `connector` and onto the marks `under`. */
function pointAt(connector: string, under: SeenMark[]): void {
  scene.under = under
  useUI.getState().setHovered({ nodeId: null, edgeId: connector })
  scene.canvas.dispatchEvent(new MouseEvent('pointermove', { buttons: 0 }))
}

let root: Root
let failed = ''
let opened = ''

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  onStage(ticketToPullRequest())
  useUI.setState({ tool: 'select', gesture: null, editing: null, dialog: null, exporting: false, diagramTransition: null, selection: { nodeIds: [], edgeIds: [] } })
  failed = between('CI pipeline', 'Coding agent').id
  opened = between('New ticket', 'Coding agent').id
  vi.mocked(lineCardWanted).mockClear()
  root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => root.render(<EndMarks />))
})

afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
  scene.under = []
  useUI.getState().setHovered({ nodeId: null, edgeId: null })
  useUI.setState({ appMode: 'factory', tool: 'select' })
  useDoc.setState({ doc: createDocument() })
})

describe('the canvas’s own tooltip at an end that leads into a diagram inside', () => {
  it('says where the end leads in Basic, where a plain connector has no card', () => {
    useUI.setState({ appMode: 'basic' })

    pointAt(failed, [markAt(failed, 'source')])

    expect(scene.canvas.title).toBe(WORDS)
  })

  it('says nothing in AI factory beside the card of that connector: the card’s tile says where the end leads', () => {
    pointAt(failed, [markAt(failed, 'source')])

    expect(scene.canvas.title).toBe('')
  })

  it('says it in AI factory where no card comes: with the Connector tool in hand', () => {
    useUI.setState({ tool: 'connect' })

    pointAt(failed, [markAt(failed, 'source')])

    expect(scene.canvas.title).toBe(WORDS)
  })

  it('asks which connector’s card comes only where a mark is under the pointer: a move over the rest of the canvas asks nothing', () => {
    pointAt(failed, [])
    pointAt(opened, [])

    expect(lineCardWanted).not.toHaveBeenCalled()

    pointAt(failed, [markAt(failed, 'source')])

    expect(lineCardWanted).toHaveBeenCalledTimes(1)
  })

  it('still says the end of another connector than the one whose card comes', () => {
    pointAt(failed, [markAt(failed, 'source'), markAt(opened, 'target', 'Goes in at Plan, inside Coding agent.')])

    expect(scene.canvas.title).toBe('Goes in at Plan, inside Coding agent.')
  })
})
