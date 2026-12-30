import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../src/model/defaults'
import type { ArchDocument, SavedView } from '../src/model/types'
import { optionsUnused } from './optionsUnused'
import type { ExportFormat, ExportRequestOptions, ExportWhat } from './render'

const LOW: SavedView = { id: 'v-low', name: 'Along the floor', pose: { position: [0, 100, 900], target: [0, 0, 0], projection: 'orthographic', zoom: 1 } }

function shop(settings: Partial<ArchDocument['settings']> = {}): ArchDocument {
  const doc = createDocument('Bakery')
  const counter = doc.layers[0].id
  doc.nodes.oven = createNode({ id: 'oven', layerId: counter, label: 'Oven' })
  doc.layers.push({ ...doc.layers[0], id: 'yard', name: 'Yard' })
  doc.nodes.van = createNode({ id: 'van', layerId: 'yard', label: 'Van' })
  return { ...doc, settings: { ...doc.settings, ...settings }, views: [LOW] }
}

const said = (options: ExportRequestOptions, { format = 'png', what = 'diagram', doc = shop() }: { format?: ExportFormat; what?: ExportWhat; doc?: ArchDocument } = {}): string[] => optionsUnused(options, what, format, doc)

const THEME = '"options.theme" changed nothing: the colours are those of the drawing. setSettings turns them, with "palette": "dark" or a "background".'
const FLAT_NAMES = '"options.labelMode" changed nothing: the flat view draws every name as the drawing has it. It is for the 3D view.'
const STAND = 'The names stand up all the same: a camera that looks down by less than 20 degrees stands every name up, whatever "options.labelMode" says.'
const NO_LAYER_NAMES = '"options.layerNames" changed nothing: a flat drawing names its layers only where they are laid apart, which "options.layersApart" does.'
const ofAModel = (key: string, instead = '') => `"options.${key}" changed nothing: it is for a 3D model (glb).${instead}`

const CLIP = 'mp4, webm and gif'
const PIXELS = `png, jpeg, webp, ${CLIP}`
const WIDE = ' Size this file with "options.width" and "options.height".'
const SCALED = ' Size this file with "options.scale".'
const notFor = (key: string, formats: string, instead = '') => `"options.${key}" changed nothing: it is for ${formats}.${instead}`

describe('the options of an export that change nothing in its file', () => {
  it.each<[string, string[], ExportRequestOptions, Parameters<typeof said>[1]?]>([
    ['the theme of the app', [THEME], { theme: 'dark' }],
    ['the theme of the app beside a flat file', [THEME], { theme: 'light' }, { format: 'svg' }],
    ['the way of the names in the flat view', [FLAT_NAMES], { mode: '2d', labelMode: 'billboard' }],
    ['names asked to lie from the front', [STAND], { view: 'front', labelMode: 'flat' }],
    ['names asked to lie from a saved view that looks along the floor', [STAND], { view: 'Along the floor', labelMode: 'flat' }],
    ['names of layers asked of a flat picture whose layers lie over one another', [NO_LAYER_NAMES], { mode: '2d', layerNames: true }],
    ['the same of an SVG', [NO_LAYER_NAMES], { layerNames: true }, { format: 'svg' }],
    ['the sheets of a 3D model beside a picture', [ofAModel('sheets', ' setSettings "showLayerPlanes": false hides the layer sheets.')], { sheets: false }],
    ['the labels and the base of a 3D model beside a PDF', [ofAModel('labels'), ofAModel('base')], { labels: false, base: false }, { format: 'pdf' }],
    ['a name that is no option and is near one', ['There is no option "layerName", so it changed nothing. Did you mean "layerNames"?'], { layerName: false }],
    ['the same beside the drawing itself', ['There is no option "LABELMODE ", so it changed nothing. Did you mean "labelMode"?'], { 'LABELMODE ': 'flat' }, { format: 'json' }],
    ['the size of a page beside a picture', [notFor('pageSize', 'pdf', WIDE)], { pageSize: 'a4' }],
    ['the margin of an SVG beside a picture', [notFor('padding', 'svg')], { padding: 40 }],
    ['what is of a clip beside a picture', [notFor('fps', CLIP), notFor('duration', CLIP), notFor('motion', CLIP)], { duration: 3, fps: 12, motion: { camera: 'orbit' } }],
    ['the quality of a PNG, which loses nothing', [notFor('quality', `jpeg, webp, ${CLIP}`)], { quality: 0.5 }],
    ['a number for the quality of a clip', ['"options.quality" changed nothing: a clip takes "medium", "high" or "very-high".'], { quality: 0.5 }, { format: 'mp4' }],
    ['a word for the quality of a JPEG', ['"options.quality" changed nothing: a picture takes a number from 0 to 1.'], { quality: 'high' }, { format: 'jpeg' }],
    ['a scale beside a width', ['"options.scale" changed nothing: the size is taken from "options.width" and "options.height".'], { scale: 3, width: 800 }],
    ['the pixels of a picture beside an SVG', [notFor('width', PIXELS, SCALED), notFor('height', PIXELS, SCALED)], { width: 800, height: 500 }, { format: 'svg' }],
    ['the pixels of a picture beside a PDF', [notFor('width', PIXELS, ' Size this file with "options.pageSize".')], { width: 800 }, { format: 'pdf' }],
    ['the font and the titles of a deck beside a PDF', [notFor('slideTitles', 'pptx'), notFor('fontFace', 'pptx')], { fontFace: 'Calibri', slideTitles: false }, { format: 'pdf' }],
    ['the pages of a file beside a picture of a story', [notFor('perLayer', 'pdf and pptx')], { perLayer: false }, { what: 'story' }],
    ['the 3D view and a camera beside an SVG', ['"options.mode" changed nothing: an SVG is flat, seen from above. A picture (png) has the 3D view.', '"options.view" changed nothing: an SVG is flat, seen from above. A picture (png) has a camera.'], { mode: '3d', view: 'top' }, { format: 'svg' }],
    ['the margin of an SVG beside the drawing itself', [notFor('padding', 'svg')], { padding: 40 }, { format: 'json' }],
  ])('%s: one sentence each', (_asked, sentences, options, of) => {
    expect(said(options, of)).toEqual(sentences)
  })

  it.each<[string, ExportRequestOptions, Parameters<typeof said>[1]?]>([
    ['no option at all', {}],
    ['names turned to the camera, or laid, in the 3D view', { labelMode: 'flat', layerNames: false }],
    ['names of layers left out of a flat picture that has none', { mode: '2d', layerNames: false }],
    ['names of layers of a flat picture whose layers are laid apart', { mode: '2d', layerNames: true }, { doc: shop({ layersApart: true }) }],
    ['names turned to the camera from the front', { view: 'front', labelMode: 'billboard' }],
    ['the flat view with a camera, which is a picture of the 3D view', { mode: '2d', view: 'iso', labelMode: 'flat' }],
    ['the way of the names in the file of the drawing', { labelMode: 'flat', mode: '2d' }, { format: 'json' }],
    ['the options of a 3D model beside one', { sheets: false, labels: true, base: false }, { format: 'glb' }],
    ['the ticks of the film of a recording', { labels: true, theme: 'dark' }, { format: 'mp4', what: 'recording' }],
    ['what a picture takes', { width: 800, height: 500, viewport: { width: 1200 }, background: 'transparent', framing: 'view', settle: 100, timeout: 9000 }],
    ['a number for the quality of a JPEG', { quality: 0.5 }, { format: 'jpeg' }],
    ['what a clip takes', { width: 800, height: 500, fps: 12, duration: 3, quality: 'high' }, { format: 'gif' }],
    ['what an SVG takes, asked flat', { mode: '2d', padding: 40, scale: 2, embedFont: false, background: 'transparent' }, { format: 'svg' }],
    ['what a PDF takes', { pageSize: 'a4', perLayer: false, includeSubDiagrams: false, includeView: false }, { format: 'pdf' }],
    ['what a deck takes', { title: 'Bakery', slideTitles: true, fontFace: 'Calibri' }, { format: 'pptx' }],
    ['an option that was left undefined', { theme: undefined, sheets: undefined }],
    ['a name that is near no option, which a newer page may know', { zephyrOfTheSea: 1 }],
  ])('%s: nothing is said', (_asked, options, of) => {
    expect(said(options, of)).toEqual([])
  })
})
