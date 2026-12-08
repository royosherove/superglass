// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { useDoc } from '../../store/docStore'
import { useSelectedEdges, useSelectedNodes } from '../../store/selectors'
import { MixedTools } from '../inspector/toolbar/MixedTools'
import { ShapeTools } from '../inspector/toolbar/ShapeTools'
import { Toolbar } from '../kit'
import { forgetWraps } from './commands'

/**
 * The selection's toolbar as the app composes it (SelectionToolbar.tsx): shapes only, or shapes with
 * connectors. No command is registered here: the button takes its own path to the dialog.
 */
function Bar() {
  const nodes = useSelectedNodes()
  const edges = useSelectedEdges()
  if (nodes.length === 0) return null
  const ids = nodes.map((node) => node.id)
  return (
    <Toolbar aria-label="Selection">
      {edges.length === 0 ? <ShapeTools nodes={nodes} ids={ids} away="top" /> : <MixedTools nodes={nodes} edges={edges} edgeIds={edges.map((edge) => edge.id)} away="top" />}
    </Toolbar>
  )
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  forgetWraps()
  resetApp()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Bar />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const labels = () => [...host.querySelectorAll<HTMLButtonElement>('button')].map((button) => button.getAttribute('aria-label'))
const wrap = () => host.querySelector<HTMLButtonElement>('[data-wrap-button]')

describe('the button "Wrap in a new shape" on the selection’s toolbar', () => {
  it('stands before Duplicate for several shapes', () => {
    act(() => select(['a', 'b']))
    expect(labels().slice(-3)).toEqual(['Wrap in a new shape', 'Duplicate', 'Delete'])
  })

  it('stands there too after a marquee that caught connectors, with two shapes or more', () => {
    act(() => select(['a', 'b'], ['ab']))
    expect(labels().slice(-3)).toEqual(['Wrap in a new shape', 'Duplicate', 'Delete'])
  })

  it('is not there for one shape, alone or with its connectors', () => {
    act(() => select(['a']))
    expect(wrap()).toBeNull()
    act(() => select(['a'], ['ab']))
    expect(wrap()).toBeNull()
    expect(labels().slice(-2)).toEqual(['Duplicate', 'Delete'])
  })

  it('opens the dialog, or says what is locked', () => {
    act(() => select(['a', 'b']))
    act(() => wrap()!.click())
    expect(ui().dialog).toBe('wrap')
    expect(toasts()).toEqual([])
    act(() => ui().openDialog(null))
    act(() => useDoc.getState().updateNode('b', { locked: true }))
    act(() => select(['a', 'b']))
    act(() => wrap()!.click())
    expect(ui().dialog).toBeNull()
    expect(toasts()).toEqual(['Route is locked: unlock it to wrap it.'])
  })
})
