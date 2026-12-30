import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fileMade, fontSaid, inFont } from '../look/testing/fontsMadeUp'
import { createDocument } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { exportDiagram } from './index'

/* What the app says once a 3D model is made of a drawing whose brand has a font. The maker of the model stands in here: no row looks into the file. */
vi.mock('./glb', () => ({ buildGlb: vi.fn(async () => new Blob(['model'])) }))
vi.mock('./capture', async (original) => ({
  ...(await original<typeof import('./capture')>()),
  whenDiagramIsSteady: vi.fn(async () => undefined),
}))

const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
const model = async (doc = createDocument('Bakery')): Promise<string[]> => {
  useDoc.getState().setDocument(doc)
  await exportDiagram('glb')
  return said()
}

beforeEach(() => useUI.setState({ toasts: [] }))

describe('a 3D model that is saved', () => {
  it('is said to have its words in the usual font, where the brand of the drawing has one', async () => {
    expect(await model(inFont(createDocument('Bakery'), fontSaid(420)))).toEqual(['The words of a 3D model are in the usual font, not in the font "Kettle Sans" of the brand.'])
  })

  it('is said nothing of where it has none', async () => {
    expect(await model()).toEqual([])
  })
})

describe('an SVG that is saved', () => {
  afterEach(() => vi.unstubAllGlobals())
  it.each([
    ['holds the letters of the font', () => new Response(fileMade(), { headers: { 'content-type': 'font/ttf' } }), 'The file holds the letters of the font "Kettle Sans" that it uses.'],
    ['has the usual font where the font is not to be had', () => new Response('{}', { status: 404 }), 'The font "Kettle Sans" of the brand is not here, or may not be put into files: the words of the file are in the usual font.'],
  ])('is said to be so where it %s', async (_, comes, says) => {
    vi.stubGlobal('fetch', async () => comes())
    useDoc.getState().setDocument(inFont(createDocument('Bakery'), fontSaid(420)))
    await exportDiagram('svg')
    expect(said()).toContain(says)
  })
})
