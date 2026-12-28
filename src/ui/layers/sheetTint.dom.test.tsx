// @vitest-environment jsdom
import { act, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { LayerRow } from './LayerRow'
import { setTick, tickNone, useTicks } from './ticks'

/**
 * The slider "Colour on the sheet" in the palette of a layer's colour: the real rows of the layers pane, the real
 * document and the real ticks, in a DOM without layout. Four layers: Vat and Press are solid, Rack is partly so,
 * and Sign is see-through.
 */
function winery(): ArchDocument {
  const doc = createDocument('Winery')
  doc.layers = [
    { ...createLayer('Vat', 0, 'vat'), solid: 1 },
    { ...createLayer('Press', 1, 'press'), solid: 1, sheetTint: 0.4 },
    { ...createLayer('Rack', 2, 'rack'), solid: 0.5 },
    createLayer('Sign', 3, 'sign'),
  ]
  doc.groundLayerId = 'vat'
  return doc
}

function Rows() {
  const layers = useDoc((s) => s.doc.layers)
  const ticked = useTicks((s) => s.ids)
  const list = useRef<HTMLDivElement>(null)
  return (
    <div role="grid" ref={list}>
      {layers.map((layer) => (
        <LayerRow key={layer.id} layer={layer} active={layer.id === 'vat'} ticked={ticked.includes(layer.id)} ground={layer.id === 'vat'} alone={false} focus={null} focused={0} dive={null} cut={null} cutRule={false} count={0} selected={0} shown={null} renaming={false} dragging={false} shift={0} listRef={list} onPointerDown={() => {}} onContextMenu={() => {}} />
      ))}
    </div>
  )
}

let host: HTMLDivElement
let root: Root

const tints = () => useDoc.getState().doc.layers.map((layer) => layer.sheetTint)
const chip = (id: ID) => host.querySelector<HTMLElement>(`[data-layer-row="${id}"] button[aria-label^="Layer colour"]`)!
const slider = () => document.querySelector<HTMLElement>('[data-layers="sheet-colour"] [role="slider"]')
/** Opens the palette of a layer's colour, as a press on its chip does. */
const openPalette = (id: ID): void => act(() => chip(id).click())

function press(name: string): void {
  for (const type of ['keydown', 'keyup']) act(() => void slider()!.dispatchEvent(new KeyboardEvent(type, { key: name, bubbles: true, cancelable: true })))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().setDocument(winery())
  useUI.setState({ activeLayerId: 'vat', viewMode: '3d' })
  tickNone()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Rows />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the slider "Colour on the sheet"', () => {
  it('stands in the palette of a layer whose sheet is solid, wholly or in part, and says its value', () => {
    expect(slider()).toBeNull()
    openPalette('press')
    expect(slider()!.getAttribute('aria-label')).toBe('Colour on the sheet of Press')
    expect(slider()!.getAttribute('aria-valuetext')).toBe('40%')
    expect(slider()!.tabIndex).toBe(0)
    openPalette('press')
    openPalette('rack')
    expect(slider()!.getAttribute('aria-valuetext')).toBe('0%')
  })

  it('is not there for a see-through sheet, for one that is outline only, nor in the flat view', () => {
    openPalette('sign')
    expect(document.querySelector('.k-colorpop')).not.toBeNull()
    expect(slider()).toBeNull()
    act(() => useDoc.getState().updateLayer('sign', { outlineOnly: true }))
    expect(slider()).toBeNull()
    act(() => useDoc.getState().updateLayer('sign', { outlineOnly: undefined, solid: 1 }))
    expect(slider()).not.toBeNull()
    act(() => useUI.setState({ viewMode: '2d' }))
    expect(slider()).toBeNull()
  })

  it('is stepped by the keys, each step one Undo, and 0% leaves no number on the layer', () => {
    openPalette('press')
    const before = useDoc.getState().past.length
    press('ArrowRight')
    expect(tints()).toEqual([undefined, 0.45, undefined, undefined])
    press('End')
    expect(tints()).toEqual([undefined, 1, undefined, undefined])
    expect(useDoc.getState().past.length).toBe(before + 2)
    press('Home')
    expect('sheetTint' in useDoc.getState().doc.layers[1]).toBe(false)
    act(() => useDoc.getState().undo())
    expect(tints()[1]).toBe(1)
  })

  it('on a ticked row sets every ticked layer whose sheet is solid, and says so', () => {
    for (const id of ['vat', 'press', 'sign']) act(() => setTick(id, true))
    openPalette('press')
    expect(slider()!.getAttribute('aria-label')).toBe('Colour on the sheet of Press. Sets both ticked layers together')
    press('End')
    expect(tints()).toEqual([1, 1, undefined, undefined])
    act(() => useDoc.getState().undo())
    expect(tints()).toEqual([undefined, 0.4, undefined, undefined])
  })

  it('is greyed and sets nothing while the sheets are switched off', () => {
    act(() => useDoc.getState().updateSettings({ showLayerPlanes: false }))
    openPalette('press')
    expect(slider()!.getAttribute('aria-disabled')).toBe('true')
    press('End')
    expect(tints()[1]).toBe(0.4)
  })
})
