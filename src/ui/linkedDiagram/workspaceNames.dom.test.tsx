// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createNode } from '../../model/defaults'
import { useLabelWithLink, useWorkspaceNames } from './workspaceNames'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const asked = vi.fn<typeof fetch>()
let root: Root
let box: HTMLElement

function Name({ id }: { id: string }) {
  const node = createNode({ id, kind: 'box', layerId: 'layer', label: id })
  return <p>{useLabelWithLink({ ...node, concept: 'linked-diagram', linkedDiagram: 'orders.arch.json' })}</p>
}

/** Draws that many Diagram shapes at once, as the opening of a drawing does, and lets the answer come. */
async function draw(count: number): Promise<void> {
  await act(async () => root.render(Array.from({ length: count }, (_, i) => <Name key={i} id={`shape ${i}`} />)))
}

beforeEach(() => {
  useWorkspaceNames.setState({ names: undefined })
  asked.mockImplementation(async () => new Response(null, { status: 404 }))
  vi.stubGlobal('fetch', asked)
  box = document.createElement('div')
  root = createRoot(box)
})

afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
  asked.mockReset()
  useWorkspaceNames.setState({ names: undefined })
})

it('Diagram shapes that are drawn at once ask for the diagrams of the workspace once', async () => {
  await draw(50)
  expect(box.querySelectorAll('p')).toHaveLength(50)
  expect(useWorkspaceNames.getState().names).toBeNull()
  expect(asked).toHaveBeenCalledTimes(1)
})

it('a Diagram shape that is drawn after the answer asks nothing', async () => {
  await draw(1)
  await draw(3)
  expect(asked).toHaveBeenCalledTimes(1)
})
