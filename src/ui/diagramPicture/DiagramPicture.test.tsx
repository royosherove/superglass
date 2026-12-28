// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { DiagramPicture } from './DiagramPicture'
import * as maker from './picture'
import { loadPictureMaker } from './usePicture'

/*
 * The small picture on the page: an `<img>` whose address holds the picture's text, made once for its reader and
 * again only when what it shows has changed. The maker is the real one, watched.
 */

let root: Root
let holder = ''
let diagram = ''

const store = () => useDoc.getState()
const made = vi.spyOn(maker, 'diagramPicture')
const img = () => document.querySelector<HTMLImageElement>('img.thumb')
const address = () => img()?.getAttribute('src') ?? ''

/** Shows the picture of `id` and waits until the maker has arrived. */
async function show(id: ID = diagram): Promise<void> {
  act(() => root.render(<DiagramPicture diagramId={id} alt="The diagram inside Holder: What is inside" className="thumb" />))
  await act(async () => void (await loadPictureMaker()))
}

/** Runs `change` on the diagram inside while it is open, as an edit of it does. */
function editInside(change: (layer: ID) => void): void {
  act(() => {
    store().enterDiagram(holder)
    change(store().doc.layers[0].id)
    store().exitDiagram()
  })
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  store().newDocument('Test')
  holder = store().addNode({ layerId: store().doc.layers[0].id, label: 'Holder' })
  diagram = store().createSubDiagram(holder, 'What is inside') ?? ''
  store().enterDiagram(holder)
  store().addNode({ layerId: store().doc.layers[0].id, label: '</svg><img src=x onerror=alert(1)>' })
  store().exitDiagram()
  made.mockClear()
  root = createRoot(document.body.appendChild(document.createElement('div')))
})

afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
})

describe('the small picture of a diagram, on the page', () => {
  it('stands as an empty plate of its box until the maker has arrived', () => {
    act(() => root.render(<DiagramPicture diagramId={diagram} alt="" className="thumb" />))
    expect(img()).toBeNull()
    expect(document.querySelector('span.thumb')).not.toBeNull()
  })

  it('is an img whose address holds the picture’s text, with words for whoever cannot see it', async () => {
    await show()
    expect(address().startsWith('data:image/svg+xml')).toBe(true)
    expect(decodeURIComponent(address())).toContain('<svg')
    expect(img()?.alt).toBe('The diagram inside Holder: What is inside')
  })

  it('puts nothing of the diagram into the page: no element of it, and no markup in the address', async () => {
    await show()
    expect(document.querySelector('svg, path, script, img:not(.thumb)')).toBeNull()
    expect(address()).not.toMatch(/[<>]/)
  })

  it('is made once, however often its reader is drawn again', async () => {
    await show()
    await show()
    await show()
    expect(made).toHaveBeenCalledTimes(1)
  })

  it('is not made again when something else of the drawing changes', async () => {
    await show()
    act(() => void store().addNode({ layerId: store().doc.layers[0].id, label: 'Beside the holder' }))
    expect(made).toHaveBeenCalledTimes(1)
  })

  it('is made again after an edit of that diagram', async () => {
    await show()
    const before = address()
    editInside((layer) => void store().addNode({ layerId: layer, x: 500, label: 'One more' }))
    expect(made).toHaveBeenCalledTimes(2)
    expect(address()).not.toBe(before)
  })

  it('is made again after a change of the drawing’s settings: the canvas colour', async () => {
    await show()
    act(() => store().updateSettings({ background: '#fafafa' }))
    expect(made).toHaveBeenCalledTimes(2)
    expect(decodeURIComponent(address())).toContain('fill="#fafafa"')
  })

  it('is made again when that diagram gets a background of its own and when it loses it, and shows it', async () => {
    await show()
    const first = address()
    const say = (background?: string) =>
      act(() =>
        store().apply((draft) => {
          if (background) draft.diagrams![diagram].background = background
          else delete draft.diagrams![diagram].background
        }),
      )
    say('#14202e')
    expect(address()).toContain(encodeURIComponent('#14202e'))
    say()
    expect(address()).toBe(first)
  })

  it('keeps nothing once its reader has gone: the next reader’s picture is made anew', async () => {
    await show()
    act(() => root.render(null))
    await show()
    expect(made).toHaveBeenCalledTimes(2)
  })

  it('stays an empty plate for a diagram the document lacks', async () => {
    await show('no-such-diagram')
    expect(img()).toBeNull()
    expect(document.querySelector('span.thumb')).not.toBeNull()
  })
})
