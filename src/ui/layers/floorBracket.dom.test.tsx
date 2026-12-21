// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { stackOf } from '../../model/testing/storeyStack'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { LayerList } from './LayerList'

/**
 * The bracket that joins the rows of layers on one storey, in the real list of the Layers panel, in a DOM
 * without layout: which rows bear a part of it, and what a listener hears of them.
 */

let host: HTMLDivElement
let root: Root

/** The list of a stack written by its names, the lowest first ("+": beside the layer before it), a box on its lowest layer. */
function listOf(...written: string[]): void {
  useDoc.getState().setDocument(stackOf(written, [[written[0].replace(/\+$/, ''), 40]]))
  useUI.setState({ activeLayerId: written[0], layerCutId: null, layerCutHeldId: null, soloRestore: null })
  act(() => root.render(<LayerList />))
}
/** Each row of the list from the top: the id of its layer and the part of a bracket that it bears, null where it bears none. */
const brackets = () => [...host.querySelectorAll<HTMLElement>('[data-layer-row]')].map((row) => [row.dataset.layerRow, row.querySelector<HTMLElement>('.layers__floor')?.dataset.floor ?? null])
const heard = (id: string) => host.querySelector(`[data-layer-row="${id}"]`)!.getAttribute('aria-label')

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the rows of layers on one storey', () => {
  it('are joined by a bracket: of a storey of two the first and the last, of a storey of three a middle one between, and the rows of other storeys bear none', () => {
    listOf('yard', 'west', 'east+', 'deck', 'port', 'keel+', 'bow+', 'mast')
    expect(brackets()).toEqual([
      ['mast', null],
      ['bow', 'first'],
      ['keel', 'middle'],
      ['port', 'last'],
      ['deck', null],
      ['east', 'first'],
      ['west', 'last'],
      ['yard', null],
    ])
  })

  it('bear a bracket that is paint alone: hidden from a listener, with no words, no button and no title', () => {
    listOf('yard', 'west', 'east+')
    const parts = [...host.querySelectorAll<HTMLElement>('.layers__floor')]
    expect(parts).toHaveLength(2)
    for (const part of parts) {
      expect([part.getAttribute('aria-hidden'), part.textContent, part.childElementCount, part.title, part.tabIndex]).toEqual(['true', '', 0, '', -1])
    }
  })

  it('say the storey in what a listener hears: every layer but the one that the others stand beside names that one', () => {
    listOf('yard', 'west', 'east+', 'far+')
    expect([heard('far'), heard('east'), heard('west'), heard('yard')]).toEqual([
      'far, no shapes, on the same floor as west',
      'east, no shapes, on the same floor as west',
      'west, no shapes',
      'yard, 1 shape, ground layer',
    ])
  })

  it('with no layer beside another the list has no bracket, and every row is heard as it was', () => {
    listOf('yard', 'deck', 'mast')
    expect(host.querySelectorAll('.layers__floor')).toHaveLength(0)
    expect(brackets().map(([, part]) => part)).toEqual([null, null, null])
    expect([heard('mast'), heard('deck'), heard('yard')]).toEqual(['mast, no shapes', 'deck, no shapes', 'yard, 1 shape, ground layer'])
  })
})
