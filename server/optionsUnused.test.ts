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
    ['an option that was left undefined', { theme: undefined, sheets: undefined }],
    ['a name that is near no option, which a newer page may know', { zephyrOfTheSea: 1 }],
  ])('%s: nothing is said', (_asked, options, of) => {
    expect(said(options, of)).toEqual([])
  })
})
