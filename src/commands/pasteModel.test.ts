// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { dataUrl } from '../files/base64'
import { FILE_LIMITS } from '../files/limits'
import { entry, factsOf } from '../files/table'
import { namedTableOf } from '../files/tableTestkit'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { bodyModel } from '../solid/body'
import { useDoc } from '../store/docStore'
import { copySelection, cutSelection, pasteText } from './clipboard'
import { doc, resetApp, select, toasts } from './defs/testkit'

vi.mock('./images', () => ({ addImageFromFile: vi.fn(async () => 'image-node') }))
vi.mock('../art/importSvg', () => ({ artworkShapeFromFile: vi.fn(async () => ({ id: 'artwork-node' })) }))
vi.mock('../persistence', () => ({ openFromText: vi.fn(), openFromFile: vi.fn(async () => {}) }))

/** A shape that stands by a stored 3D model, copied, cut and pasted by the commands a person's keys run. */

const FORM = new Uint8Array(32 + 18 * 12).fill(7)
const FACTS = factsOf(FORM)
const tower = entry('tower.stl.solid', FACTS, { data: dataUrl(FACTS.type, FORM), solid: { triangles: 12, box: [0.5, 0.25, 1], plain: true } })

/** A drawing with two shapes that stand by the one stored model. */
function drawing(): ArchDocument {
  const document = createDocument('Models')
  document.files = { f1: tower }
  for (const id of ['one', 'two']) {
    document.nodes[id] = { ...createNode({ id, kind: 'art', layerId: document.groundLayerId, label: 'Tower', size: { width: 80, depth: 160, height: 160 } }), file: 'f1' }
  }
  return document
}

/** How many shapes of the open drawing stand by a model. */
const models = (): number => Object.values(doc().nodes).filter((node) => bodyModel(node, doc().files) !== null).length

function copyOf(ids: string[]): string {
  resetApp(drawing())
  select(ids)
  return copySelection()!
}

describe('a 3D model copied and pasted', () => {
  it('is one more model that stands by the same file, and a second paste one more again', () => {
    const text = copyOf(['one'])
    pasteText(text)
    expect(models()).toBe(3)
    pasteText(text)
    expect(models()).toBe(4)
    expect(doc().files).toEqual({ f1: tower })
    expect(toasts()).toEqual([])
  })

  it('comes back by a paste after it was cut', () => {
    resetApp(drawing())
    select(['one'])
    const text = cutSelection()!
    expect(models()).toBe(1)
    pasteText(text)
    expect(models()).toBe(2)
  })

  it('is taken back by one Undo', () => {
    pasteText(copyOf(['one']))
    useDoc.getState().undo()
    expect(Object.keys(doc().nodes)).toEqual(['one', 'two'])
    expect(models()).toBe(2)
  })

  it('stands in another drawing, which gains its entry with the bytes in the paste’s own step', () => {
    const text = copyOf(['one', 'two'])
    resetApp(createDocument('Landing'))
    pasteText(text)
    expect(doc().files).toEqual({ f1: tower })
    expect(models()).toBe(2)
    useDoc.getState().undo()
    expect(doc().files).toBeUndefined()
  })

  it('stands by its model in a drawing whose full table takes its file in the room that a deleted card left: nothing is said of a model', () => {
    const text = copyOf(['one'])
    resetApp({ ...createDocument('Full'), ...namedTableOf(FILE_LIMITS.entries, ['f7']) })
    pasteText(text)
    expect(models()).toBe(1)
    expect(toasts()).toEqual([])
  })

  it('says once that the models did not come along where the copy carries no file, and leaves plain boxes', () => {
    const text = JSON.stringify({ ...JSON.parse(copyOf(['one', 'two'])), files: undefined })
    resetApp(createDocument('Landing'))
    pasteText(text)
    expect(Object.values(doc().nodes).map((node) => [node.kind, node.label, node.file])).toEqual([
      ['roundedBox', 'Tower', undefined],
      ['roundedBox', 'Tower', undefined],
    ])
    expect(toasts()).toEqual(['The 3D models of 2 shapes did not come along, so they are plain boxes here.'])
    resetApp(createDocument('Landing'))
    pasteText(JSON.stringify({ ...JSON.parse(copyOf(['one'])), files: undefined }))
    expect(toasts()).toEqual(['The 3D model of 1 shape did not come along, so it is a plain box here.'])
  })
})
