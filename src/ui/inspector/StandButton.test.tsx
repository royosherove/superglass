// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { standPictureCommands } from '../../commands/defs/standPicture'
import { STAND_WORDS } from '../../commands/defs/standPictureWords'
import { splitDefs } from '../../commands/meta'
import { registerCommands } from '../../commands/registry'
import { createDocument, createNode } from '../../model/defaults'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ShapeIdentity } from './shapeBodies'

/** The button in the row "Artwork" of a shape's options that stands its picture up, and the one that lays it flat. */

const SIGN = '<svg viewBox="0 0 80 40"><rect width="80" height="40" fill="#e2572b"/><circle cx="40" cy="20" r="8" fill="#fff4e0"/></svg>'

let host: HTMLDivElement
let root: Root

function Shown({ id }: { id: ID }) {
  const node = useDoc((s) => s.doc.nodes[id])
  return <ShapeIdentity view="bar" nodes={[node]} ids={[id]} />
}

function open(id: ID): void {
  const drawing = createDocument('Bakery')
  const layerId = drawing.layers[0].id
  drawing.nodes.sign = createNode({ id: 'sign', layerId, x: 0, z: 0, label: 'Corner bakery', artSvg: SIGN })
  drawing.nodes.oven = createNode({ id: 'oven', layerId, kind: 'box', x: 300, z: 0, label: 'Oven' })
  useDoc.getState().setDocument(drawing)
  useUI.getState().select({ nodeIds: [id] })
  act(() => root.render(<Shown id={id} />))
}

const button = (title: string) => [...host.querySelectorAll('button')].find((one) => one.textContent?.trim() === title)

async function press(title: string): Promise<void> {
  await act(async () => {
    button(title)!.click()
    for (let turn = 0; turn < 3; turn++) {
      await vi.dynamicImportSettled()
      await new Promise((done) => setTimeout(done, 0))
    }
  })
}

beforeAll(() => registerCommands(splitDefs(standPictureCommands())))
beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the button of a standing picture', () => {
  it('stands the picture up and then offers the way back', async () => {
    open('sign')
    expect(button(STAND_WORDS.flat.title)).toBeUndefined()
    await press(STAND_WORDS.up.title)
    expect(useDoc.getState().doc.nodes.sign.parts).toBeDefined()
    expect(button(STAND_WORDS.up.title)).toBeUndefined()
    await press(STAND_WORDS.flat.title)
    expect(useDoc.getState().doc.nodes.sign.artSvg).toBeDefined()
  })

  it('rests while the shape is locked', () => {
    open('sign')
    act(() => useDoc.getState().updateNodes(['sign'], { locked: true }))
    expect(button(STAND_WORDS.up.title)?.disabled).toBe(true)
  })

  it('is not there for a plain shape', () => {
    open('oven')
    expect(button(STAND_WORDS.up.title) ?? button(STAND_WORDS.flat.title)).toBeUndefined()
  })
})
