// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, LabelMode } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { DiagramSections } from './DiagramSections'
import { LABEL_MODES } from './options'

/** The line under the field Labels of the Design tab: what the choice in hand does and, only while a shape shows its name its own way, how many do. */

let host: HTMLElement
let root: Root

/** A yard of three sheds; `kept` of them say a way of their own for their name. */
function yard(kept: number): ArchDocument {
  const made = createDocument('Yard')
  const layerId = made.layers[0].id
  for (const [at, id] of ['shed', 'barn', 'silo'].entries()) {
    made.nodes[id] = createNode({ id, layerId, kind: 'roundedBox', x: at * 300, ...(at < kept && { style: { labelMode: 'flat' } }) })
  }
  return made
}

const hintOf = (mode: LabelMode) => LABEL_MODES.find(({ value }) => value === mode)!.hint!
const says = (sentence: string) => [...host.querySelectorAll('*')].some((element) => element.children.length === 0 && element.textContent === sentence)
const show = (doc: ArchDocument) => act(() => useDoc.getState().setDocument(doc))
const setLabels = (labelMode: LabelMode) => act(() => useDoc.getState().updateSettings({ labelMode }))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.scrollIntoView ??= () => {}
  useDoc.getState().setDocument(yard(0))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<DiagramSections shown factory={false} />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the line under the field Labels', () => {
  it.each(['flat', 'billboard'] as const)('while no shape keeps a way of its own says what %s does and nothing more, to the letter', (mode) => {
    setLabels(mode)
    expect(says(hintOf(mode))).toBe(true)
    expect(host.textContent).not.toMatch(/keeps? (its|their) own/)
  })

  it('says after it that 1 shape keeps its own, and that 3 shapes keep their own, in both states of the setting', () => {
    show(yard(1))
    expect(says(`${hintOf('flat')} 1 shape keeps its own.`)).toBe(true)
    show(yard(3))
    expect(says(`${hintOf('flat')} 3 shapes keep their own.`)).toBe(true)
    setLabels('billboard')
    expect(says(`${hintOf('billboard')} 3 shapes keep their own.`)).toBe(true)
  })
})
