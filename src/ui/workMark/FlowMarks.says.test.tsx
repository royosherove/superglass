// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { settledInto } from '../../geometry/testing/sankeys'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { budget, withSankeyOf } from '../../model/testing/sankeys'
import type { ArchDocument } from '../../model/types'
import { DOTS_FOLLOW_SHARES } from '../../sim/flowLines'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { FlowBar } from '../FlowBar'

/** The row of words above the data flow's bar while a Sankey plays, in the bar as the stage mounts it, wired to the real stores. */

let host: HTMLDivElement
let root: Root

const block = () => host.querySelector<HTMLElement>('[data-testid="flow-marks"]')
const says = () => host.querySelector<HTMLElement>('[data-testid="flow-says"]')

/** The budget where its layout puts it, counted in TWh. */
function budgetInTWh(): ArchDocument {
  const doc = settledInto(budget())
  doc.sankeys!.sk1.unit = 'TWh'
  return doc
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // The data flow is Basic's: elsewhere it stands down.
  useUI.setState({ appMode: 'basic' })
  useDoc.getState().setDocument(budgetInTWh())
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<FlowBar />))
})

afterEach(() => {
  act(() => useSim.getState().stop())
  act(() => root.unmount())
  host.remove()
  useUI.setState({ appMode: 'factory' })
})

describe('the row of words of a Sankey above the data flow’s bar', () => {
  it('is not there at rest, says from Play what a dot stands for and how long a round takes, and goes with Stop', () => {
    expect(block()).toBeNull()
    act(() => useSim.getState().play())
    expect(says()!.textContent).toMatch(/^One dot is [0-9.]+ TWh\. A round takes 20 s\.$/)
    act(() => useSim.getState().stop())
    expect(says()).toBeNull()
  })

  it('is words in a row of the list and no control: nothing in it takes a press or the keyboard', () => {
    act(() => useSim.getState().play())
    const row = says()!
    expect(row.getAttribute('role')).toBe('listitem')
    expect(row.parentElement).toBe(block())
    expect(row.querySelector('button, a, input, [tabindex]')).toBeNull()
    expect(row.matches('button, a, input, [tabindex]')).toBe(false)
  })

  it('stands in the block alone where no colour has a line', () => {
    // One bar alone sends and, under One colour, no dot wears the fill of its bar: the list has no line.
    const doc = settledInto(withSankeyOf(createDocument('One way'), [['In', 'Out', 40]]))
    doc.sankeys!.sk1.theme = 'one'
    act(() => useDoc.getState().setDocument(doc))
    act(() => useSim.getState().play())
    expect(says()!.textContent).toMatch(/^One dot is [0-9.]+\. A round takes 20 s\.$/)
    expect(block()!.querySelectorAll('[role="listitem"]')).toHaveLength(1)
  })

  it('follows the drawing while data flows: a connector that feeds a bar from outside turns the sentence', () => {
    act(() => useSim.getState().play())
    act(() => {
      const { doc } = useDoc.getState()
      const feeder = createNode({ id: 'feeder', layerId: doc.layers[0].id, x: -400, z: 0, sim: { rate: 5 } })
      const feeds = createEdge({ id: 'feeds', source: 'feeder', target: 'Salary' })
      useDoc.getState().setDocument({ ...doc, nodes: { ...doc.nodes, feeder }, edges: { ...doc.edges, feeds } })
    })
    expect(says()!.textContent).toBe(DOTS_FOLLOW_SHARES)
  })
})
