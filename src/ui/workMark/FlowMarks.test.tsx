// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useSim } from '../../sim/simStore'
import { docOf } from '../../sim/testkit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { MARK_COLOURS } from '../../workMark/colours'
import { FLOW_MARKS } from '../../workMark/words'
import { FlowBar } from '../FlowBar'
import { setMark } from './edits'
import { FlowMarks } from './FlowMarks'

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

describe('Basic’s block of marks, where data starts at two or more shapes', () => {
  const [PINK, GREEN, SKY, BRICK, BLUE, ORANGE] = MARK_COLOURS.map(({ color }) => color)
  const lines = () => [...(block()?.querySelectorAll('[role="listitem"]') ?? [])].map((line) => line.textContent)
  const dots = () => [...(block()?.querySelectorAll('svg > g:first-child') ?? [])].map((tile) => tile.getAttribute('fill'))

  /** Each shape of `ids` sends to the one shape "Store". The ids a to h wish green, sky blue, brick red, blue, orange, pink, green and sky blue. */
  function starts(ids: string[]): ArchDocument {
    return docOf(
      [...ids.map((id, row) => ({ id, kind: 'box' as const, label: `Shape ${id}`, x: 0, z: row * 200 })), { id: 's', kind: 'box', label: 'Store', x: 400, z: 0 }],
      ids.map((id) => ({ id: `${id}s`, source: id, target: 's' })),
    )
  }

  // The data flow is Basic's: in AI factory it stands down and its bar is not on the stage.
  beforeEach(() => useUI.setState({ appMode: 'basic' }))
  afterEach(() => useUI.setState({ appMode: 'factory' }))

  function showBlock(doc: ArchDocument, flowing: boolean): void {
    act(() => useDoc.getState().setDocument(doc))
    act(() => root.render(<FlowMarks flowing={flowing} />))
  }

  it('names no starting point at rest: a drawing that was opened has nothing new on its stage', () => {
    showBlock(starts(['a', 'b', 'c']), false)
    expect(block()).toBeNull()
  })

  it('says while data flows which colour is from which starting point, in the order of the document', () => {
    showBlock(starts(['a', 'b', 'c']), true)
    expect(lines()).toEqual(['from Shape a', 'from Shape b', 'from Shape c'])
    expect(dots()).toEqual([GREEN, SKY, BRICK])
  })

  it('names the shapes marked by hand first, at rest too, and the starting points after them while data flows', () => {
    const doc = starts(['a', 'b', 'c'])
    doc.nodes.s.mark = { color: '#123456' }
    showBlock(doc, false)
    expect(lines()).toEqual(['from Store'])
    showBlock(doc, true)
    expect(lines()).toEqual(['from Store', 'from Shape a', 'from Shape b', 'from Shape c'])
    expect(dots()).toEqual(['#123456', GREEN, SKY, BRICK])
  })

  it('names six starting points and says how many more there are', () => {
    showBlock(starts(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']), true)
    expect(lines()).toEqual(['from Shape a', 'from Shape b', 'from Shape c', 'from Shape d', 'from Shape e', 'from Shape f', 'and 2 more'])
    expect(dots()).toEqual([GREEN, SKY, BRICK, BLUE, ORANGE, PINK])
  })

  it('is not there while data flows from one starting point alone', () => {
    showBlock(starts(['a']), true)
    expect(block()).toBeNull()
  })

  it('stands in the bar from Play until Stop', () => {
    act(() => useDoc.getState().setDocument(starts(['a', 'b'])))
    expect(block()).toBeNull()
    act(() => useSim.getState().play())
    expect(lines()).toEqual(['from Shape a', 'from Shape b'])
    act(() => useSim.getState().stop())
    expect(block()).toBeNull()
  })
})
