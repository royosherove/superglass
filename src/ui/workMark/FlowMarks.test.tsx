// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { FLOW_MARKS } from '../../workMark/words'
import { FlowBar } from '../FlowBar'
import { setMark } from './edits'

/** Basic's block of marks, in the data flow's bar as the stage mounts it, wired to the real stores. */

let host: HTMLDivElement
let root: Root

const bar = () => host.querySelector<HTMLElement>('.flowbar')!
const block = () => host.querySelector<HTMLElement>('[data-testid="flow-marks"]')

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const doc = createDocument('Flow marks')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, kind: 'box', label: 'Orders\nin' })
  doc.nodes.b = createNode({ id: 'b', layerId, kind: 'box', label: '' })
  useDoc.getState().setDocument(doc)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<FlowBar />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('Basic’s block of marks', () => {
  it('is not on the stage where no shape is marked: the bar holds what it always held', () => {
    expect(block()).toBeNull()
    expect(bar().children).toHaveLength(1)
    expect(bar().firstElementChild?.getAttribute('data-testid')).toBe('flow-bar')
  })

  it('says which colour is from which shape, a line for each marked shape, above the bar; and goes with the last mark', () => {
    act(() => setMark(['a'], { color: '#cc79a7' }))
    act(() => setMark(['b'], { color: '#009e73' }))
    expect(block()?.getAttribute('aria-label')).toBe(FLOW_MARKS)
    expect([...block()!.querySelectorAll('[role="listitem"]')].map((line) => line.textContent)).toEqual(['from Orders in', 'from a shape with no name'])
    expect([...block()!.querySelectorAll('svg > g:first-child')].map((tile) => tile.getAttribute('fill'))).toEqual(['#cc79a7', '#009e73'])
    expect(bar().firstElementChild).toBe(block())
    act(() => setMark(['a', 'b'], null))
    expect(block()).toBeNull()
  })
})
