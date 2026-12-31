import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../src/model/defaults'
import type { ArchDocument, SavedView } from '../src/model/types'
import { optionsUnused } from './optionsUnused'
import type { ExportFormat, ExportRequestOptions, ExportWhat } from './render'

const LOW: SavedView = { id: 'v-low', name: 'Along the floor', pose: { position: [0, 100, 900], target: [0, 0, 0], projection: 'orthographic', zoom: 1 } }

const PLAN: SavedView = { id: 'v-plan', name: 'Plan', pose: { position: [0, 900, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 } }

function shop(settings: Partial<ArchDocument['settings']> = {}): ArchDocument {
  const doc = createDocument('Bakery')
  const counter = doc.layers[0].id
  doc.nodes.oven = createNode({ id: 'oven', layerId: counter, label: 'Oven' })
  doc.layers.push({ ...doc.layers[0], id: 'yard', name: 'Yard' })
  doc.nodes.van = createNode({ id: 'van', layerId: 'yard', label: 'Van' })
  return { ...doc, settings: { ...doc.settings, ...settings }, views: [LOW, PLAN] }
}

const said = (options: ExportRequestOptions, { format = 'png', what = 'diagram', doc = shop() }: { format?: ExportFormat; what?: ExportWhat; doc?: ArchDocument } = {}): string[] => optionsUnused(options, what, format, doc)

const THEME = '"options.theme" changed nothing: the colours are those of the drawing. setSettings turns them, with "palette": "dark" or a "background".'
const FLAT_NAMES = '"options.labelMode" changed nothing: the flat view draws every name as the drawing has it. It is for the 3D view.'
const NOT_FLAT = '"options.mode" changed nothing: a camera is of the 3D view, so this is not the flat picture. Leave "options.view" out for the flat view from above.'
const STAND = 'The names stand up all the same: a camera that looks down by less than 20 degrees stands every name up, whatever "options.labelMode" says.'
const NO_LAYER_NAMES = '"options.layerNames" changed nothing: a flat drawing names its layers only where they are laid apart, which "options.layersApart" does.'
const ofAModel = (key: string, instead = '') => `"options.${key}" changed nothing: it is for a 3D model (glb).${instead}`

const CLIP = 'mp4, webm and gif'
const PIXELS = `png, jpeg, webp, ${CLIP}`
const WIDE = ' Size this file with "options.width" and "options.height".'
const SCALED = ' Size this file with "options.scale".'
const SLIDES = (keys: string, without = ''): string => `${keys} changed nothing: the slides are flat, seen from above. With "options.includeView"${without} the deck opens with a picture of the view.`
const FLAT_PAGES = (keys: string): string => `${keys} changed nothing: the pages are flat, seen from above. With "options.includeView" the PDF opens with a picture of the view.`
const NONE = '"options.projection" changed nothing: the flat view has none. Leave "options.mode"'
const OPENS = (file: string): string => `the ${file} then opens with a picture of the 3D view.`
const NO_CAMERA = (keys: string): string => `${keys} changed nothing: a 3D model is turned by whoever opens it. A picture (png) has a camera.`
const NO_PICTURE = (keys: string): string => `${keys} changed nothing: a JSON file holds the drawing, not a picture of it. Export a picture (png) for that.`
const NO_PICTURE_IN_TEXT = (keys: string): string => `${keys} changed nothing: a Markdown file holds words, not a picture of the drawing.`
const NOT_CLOSER = '"options.shapes" changed nothing: only a picture (png) closes in on shapes. "options.layer" takes one layer alone.'
const notFor = (key: string, formats: string, instead = '') => `"options.${key}" changed nothing: it is for ${formats}.${instead}`

describe('the options of an export that change nothing in its file', () => {
  it.each<[string, string[], ExportRequestOptions, Parameters<typeof said>[1]?]>([
    ['the theme of the app', [THEME], { theme: 'dark' }],
    ['the theme of the app beside a flat file', [THEME], { theme: 'light' }, { format: 'svg' }],
    ['the way of the names in the flat view', [FLAT_NAMES], { mode: '2d', labelMode: 'billboard' }],
    ['the flat view beside a camera, which gives a picture of the 3D view', [NOT_FLAT], { mode: '2d', view: 'iso', labelMode: 'flat' }],
    ['the same beside a saved view', [NOT_FLAT], { mode: '2d', view: 'Along the floor' }],
    ['the same of a clip', [NOT_FLAT], { mode: '2d', view: 'clearest' }, { format: 'gif' }],
    ['the same of the picture that a deck opens with', [NOT_FLAT], { mode: '2d', view: 'top', includeView: true }, { format: 'pptx' }],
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
    ['a camera beside a deck', [SLIDES('"options.view"')], { view: 'clearest' }, { format: 'pptx' }],
    ['all that is of the view beside a deck', [SLIDES('"options.mode", "options.view", "options.framing", "options.viewport" and "options.projection"')], { projection: 'orthographic', viewport: { width: 1200 }, framing: 'view', view: 'top', mode: '3d' }, { format: 'pptx' }],
    ['a camera beside a deck that says it has no picture of the view', [SLIDES('"options.view"')], { view: 'top', includeView: false }, { format: 'pptx' }],
    ['a camera beside a deck with no title slide', [SLIDES('"options.view"', ', and "options.slideTitles" left out,')], { view: 'top', slideTitles: false }, { format: 'pptx' }],
    ['a camera beside a PDF that leaves the picture of the view out', [FLAT_PAGES('"options.mode" and "options.view"')], { mode: '3d', view: 'top', includeView: false }, { format: 'pdf' }],
    ['the framing and the stage beside a PDF of the flat view', [FLAT_PAGES('"options.framing" and "options.viewport"')], { mode: '2d', framing: 'view', viewport: { width: 1200 } }, { format: 'pdf' }],
    ['a projection beside a flat picture', [`${NONE} out for the 3D view.`], { mode: '2d', projection: 'orthographic' }],
    ['the same beside a flat clip', [`${NONE} out for the 3D view.`], { mode: '2d', projection: 'orthographic' }, { format: 'gif' }],
    ['the same beside a saved view that is flat too', [`${NONE} out for the 3D view.`], { mode: '2d', view: 'Plan', projection: 'orthographic' }],
    ['the same beside a PDF of the flat view', [`${NONE} out: ${OPENS('PDF')}`], { mode: '2d', projection: 'orthographic' }, { format: 'pdf' }],
    ['the same where that PDF opens with a picture of the view', [`${NONE} out: ${OPENS('PDF')}`], { mode: '2d', projection: 'orthographic', includeView: true }, { format: 'pdf' }],
    ['a projection and a framing beside a PDF of the flat view, each with its own way', [`${NONE} out: ${OPENS('PDF')}`, FLAT_PAGES('"options.framing"')], { mode: '2d', projection: 'orthographic', framing: 'view' }, { format: 'pdf' }],
    ['a projection beside a deck of the flat view', [`${NONE} out and add "options.includeView": ${OPENS('deck')}`], { mode: '2d', projection: 'orthographic' }, { format: 'pptx' }],
    ['the same beside a deck with no title slide', [`${NONE} and "options.slideTitles" out and add "options.includeView": ${OPENS('deck')}`], { mode: '2d', projection: 'orthographic', slideTitles: false }, { format: 'pptx' }],
    ['the same where that deck opens with a picture of the view', [`${NONE} out: ${OPENS('deck')}`], { mode: '2d', projection: 'orthographic', includeView: true }, { format: 'pptx' }],
    ['a camera beside a 3D model', [NO_CAMERA('"options.mode" and "options.view"')], { mode: '2d', view: 'top' }, { format: 'glb' }],
    ['the way of the names beside a file that is flat', [FLAT_NAMES], { labelMode: 'flat' }, { format: 'svg' }],
    ['the same beside a deck', [FLAT_NAMES], { labelMode: 'billboard' }, { format: 'pptx' }],
    ['shapes to close in on beside an SVG', [NOT_CLOSER], { shapes: ['Oven'] }, { format: 'svg' }],
    ['shapes to close in on beside a deck', [NOT_CLOSER], { shapes: ['Oven'] }, { format: 'pptx' }],
    ['shapes to close in on beside a 3D model', [NOT_CLOSER], { shapes: ['Oven'] }, { format: 'glb' }],
    ['the margin of an SVG beside the drawing itself', [notFor('padding', 'svg')], { padding: 40 }, { format: 'json' }],
    ['the view and the camera beside the drawing itself', [NO_PICTURE('"options.mode" and "options.view"')], { mode: '2d', view: 'top' }, { format: 'json' }],
    ['the same with a framing, which some pictures alone take', [notFor('framing', 'png, jpeg, webp, pdf and pptx'), NO_PICTURE('"options.view"')], { framing: 'view', view: 'top' }, { format: 'json' }],
    ['all else that is of a picture beside the drawing itself', [NO_PICTURE('"options.shapes", "options.layerNames" and "options.theme"')], { theme: 'dark', layerNames: true, shapes: ['Oven'] }, { format: 'json' }],
    ['the view and the camera beside a definition', ['"options.mode" and "options.view" changed nothing: a YAML file holds the drawing, not a picture of it. Export a picture (png) for that.'], { mode: '3d', view: 'top' }, { format: 'yaml', what: 'definition' }],
    ['the view, the camera and the way of the names beside a story as text', [NO_PICTURE_IN_TEXT('"options.mode", "options.view" and "options.labelMode"')], { mode: '2d', view: 'top', labelMode: 'flat' }, { format: 'md', what: 'story' }],
  ])('%s: one sentence each', (_asked, sentences, options, of) => {
    expect(said(options, of)).toEqual(sentences)
  })

  it.each<[string, ExportRequestOptions, Parameters<typeof said>[1]?]>([
    ['no option at all', {}],
    ['names turned to the camera, or laid, in the 3D view', { labelMode: 'flat', layerNames: false }],
    ['names of layers left out of a flat picture that has none', { mode: '2d', layerNames: false }],
    ['names of layers of a flat picture whose layers are laid apart', { mode: '2d', layerNames: true }, { doc: shop({ layersApart: true }) }],
    ['names turned to the camera from the front', { view: 'front', labelMode: 'billboard' }],
    ['the flat view with a saved view that looks straight down without perspective, which is flat', { mode: '2d', view: 'Plan' }],
    ['the way of the names in the file of the drawing, which keeps it', { labelMode: 'flat' }, { format: 'json' }],
    ['the numbers of a story as text', { runNumbers: false, scenario: 'Monday' }, { format: 'md', what: 'story' }],
    ['the options of a 3D model beside one', { sheets: false, labels: true, base: false }, { format: 'glb' }],
    ['the ticks of the film of a recording', { labels: true, theme: 'dark' }, { format: 'mp4', what: 'recording' }],
    ['what a picture takes', { width: 800, height: 500, viewport: { width: 1200 }, background: 'transparent', framing: 'view', settle: 100, timeout: 9000 }],
    ['a number for the quality of a JPEG', { quality: 0.5 }, { format: 'jpeg' }],
    ['what a clip takes', { width: 800, height: 500, fps: 12, duration: 3, quality: 'high' }, { format: 'gif' }],
    ['what an SVG takes, asked flat', { mode: '2d', padding: 40, scale: 2, embedFont: false, background: 'transparent' }, { format: 'svg' }],
    ['what a PDF takes', { pageSize: 'a4', perLayer: false, includeSubDiagrams: false, includeView: false }, { format: 'pdf' }],
    ['the picture of the view that a PDF of the 3D view opens with', { view: 'top', framing: 'view', viewport: { width: 1200 }, labelMode: 'flat', shapes: ['Oven'] }, { format: 'pdf' }],
    ['a camera beside a PDF asked flat, which turns that picture to the 3D view', { mode: '2d', view: 'top' }, { format: 'pdf' }],
    ['the picture of the view that a deck was asked with', { includeView: true, mode: '3d', view: 'top', framing: 'view', viewport: { width: 1200 }, projection: 'orthographic' }, { format: 'pptx' }],
    ['the flat view of a deck, which is flat', { mode: '2d' }, { format: 'pptx' }],
    ['the 3D view and the way of the names of a 3D model', { mode: '3d', labelMode: 'billboard' }, { format: 'glb' }],
    ['what a deck takes', { title: 'Bakery', slideTitles: true, fontFace: 'Calibri' }, { format: 'pptx' }],
    ['an option that was left undefined', { theme: undefined, sheets: undefined }],
    ['a name that is near no option, which a newer page may know', { zephyrOfTheSea: 1 }],
    ['a projection of a picture of the 3D view, and of one that a camera turns there', { mode: '2d', view: 'top', projection: 'orthographic' }, { format: 'pdf' }],
  ])('%s: nothing is said', (_asked, options, of) => {
    expect(said(options, of)).toEqual([])
  })
})
