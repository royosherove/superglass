import { closest } from '../src/api/fields'
import { liesApart } from '../src/model/layersApart'
import { listWords } from '../src/model/listWords'
import type { ArchDocument } from '../src/model/types'
import { cameraDrawsFile, cameraStandsNamesUp, drawnFlat, isFlatView, showsTheView } from './pictureNames'
import type { ExportFormat, ExportRequestOptions, ExportWhat } from './render'

/**
 * The options of an export that change nothing in the file that was asked: a sentence for each, said with the file by
 * the command and by the tools. Each names the option as the API takes it ("options.theme"), which every door turns
 * into its own word, and where there is one the way to what was wanted. An option that does what it says, and one that
 * is refused, is not here.
 */

/** The formats that are texts or the drawing itself, each with what such a file holds in place of a picture. */
const NO_PICTURE: Readonly<Partial<Record<ExportFormat, string>>> = {
  json: 'a JSON file holds the drawing, not a picture of it. Export a picture (png) for that.',
  yaml: 'a YAML file holds the drawing, not a picture of it. Export a picture (png) for that.',
  md: 'a Markdown file holds words, not a picture of the drawing.',
}

const PICTURES: readonly ExportFormat[] = ['png', 'jpeg', 'webp']
const CLIPS: readonly ExportFormat[] = ['mp4', 'webm', 'gif']
const PAGES: readonly ExportFormat[] = ['pdf', 'pptx']

/** The options that some formats alone take, whatever is exported, each with those formats: beside any other file it changes nothing. */
const TAKEN_BY: Readonly<Record<string, readonly ExportFormat[]>> = {
  width: [...PICTURES, ...CLIPS],
  height: [...PICTURES, ...CLIPS],
  scale: [...PICTURES, 'svg'],
  viewport: [...PICTURES, ...CLIPS, ...PAGES],
  background: [...PICTURES, ...CLIPS, ...PAGES, 'svg'],
  framing: [...PICTURES, ...PAGES],
  quality: ['jpeg', 'webp', ...CLIPS],
  fps: CLIPS,
  duration: CLIPS,
  motion: CLIPS,
  padding: ['svg'],
  embedFont: ['svg'],
  pageSize: ['pdf'],
  perLayer: PAGES,
  includeSubDiagrams: PAGES,
  includeView: PAGES,
  title: ['pptx'],
  slideTitles: ['pptx'],
  fontFace: ['pptx'],
  sheets: ['glb'],
  labels: ['glb'],
  base: ['glb'],
}

/** The options that say how large a file is drawn, by its format. */
const SIZE_FROM: Readonly<Partial<Record<ExportFormat, string>>> = {
  ...Object.fromEntries([...PICTURES, ...CLIPS].map((format) => [format, '"options.width" and "options.height"'])),
  svg: '"options.scale"',
  pdf: '"options.pageSize"',
}
const OF_THE_SIZE = ['width', 'height', 'scale', 'pageSize']

/** The options that say from where the drawing is looked at, and how near: a file with no picture of the view takes none of them. */
const OF_THE_VIEW = ['mode', 'view', 'framing', 'viewport', 'projection', 'shapes'] as const
/** The options that say how a picture looks: a file that is no picture takes none of them, whatever is exported. The drawing itself keeps the way of its names (`labelMode`). */
const OF_A_PICTURE = ['mode', 'view', 'projection', 'shapes', 'labelMode', 'layerNames', 'theme'] as const
/** Why the way of the names changes nothing where the drawing is seen from above. */
const FLAT_NAMES = 'the flat view draws every name as the drawing has it. It is for the 3D view.'

/** Why an option of `OF_THE_VIEW` changes nothing in a file of this format that has no picture of the view, with the way to what was wanted. */
function noView(key: (typeof OF_THE_VIEW)[number], options: ExportRequestOptions, format: ExportFormat): string {
  if (key === 'shapes') return 'only a picture (png) closes in on shapes. "options.layer" takes one layer alone.'
  if (format === 'glb') return 'a 3D model is turned by whoever opens it. A picture (png) has a camera.'
  if (format === 'svg') return `an SVG is flat, seen from above. A picture (png) has ${key === 'mode' ? 'the 3D view' : 'a camera'}.`
  const [pages, file] = format === 'pptx' ? ['slides', 'deck'] : ['pages', 'PDF']
  const without = options.slideTitles === false && format === 'pptx' ? ', and "options.slideTitles" left out,' : ''
  return `the ${pages} are flat, seen from above. With "options.includeView"${without} the ${file} opens with a picture of the view.`
}

/** Why a projection changes nothing where the flat view is drawn, with the way to a picture that has one: a file whose pages are flat has it in the picture of the view that it opens with. */
function flatHasNone(options: ExportRequestOptions, format: ExportFormat): string {
  const out = 'the flat view has none. Leave "options.mode" out'
  if (format === 'pdf') return `${out}: the PDF then opens with a picture of the 3D view.`
  if (format !== 'pptx') return `${out} for the 3D view.`
  const titles = options.slideTitles === false ? ' and "options.slideTitles"' : ''
  return `${out.replace(' out', `${titles} out`)}${options.includeView === true ? '' : ' and add "options.includeView"'}: the deck then opens with a picture of the 3D view.`
}

/** The options that an export has, by their keys: a key that is none of them and is near one was meant as that one. */
const OPTION_KEYS: readonly string[] = [
  ...Object.keys(TAKEN_BY),
  ...['mode', 'view', 'camera', 'theme', 'settle', 'timeout'],
  ...['what', 'diagram', 'layer', 'shapes', 'only', 'phase', 'labelMode', 'layerNames', 'layersApart', 'projection', 'runNumbers'],
  ...['scenario', 'beat', 'time', 'part', 'whatIf', 'lens', 'work', 'movie', 'second', 'steps', 'run', 'scenarioName'],
  ...['sheetsOfOneSize', 'layerIds', 'take', 'script', 'hover', 'pointer', 'canvasTools'],
]

/** Why an option of `TAKEN_BY` changes nothing in a file of this format, with the option to use in its place where there is one; null where it is taken. */
function notTaken(key: string, options: ExportRequestOptions, format: ExportFormat): string | null {
  const formats = TAKEN_BY[key]
  if (!formats.includes(format)) {
    const size = OF_THE_SIZE.includes(key) ? SIZE_FROM[format] : undefined
    const instead = size !== undefined ? ` Size this file with ${size}.` : key === 'sheets' && NO_PICTURE[format] === undefined ? ' setSettings "showLayerPlanes": false hides the layer sheets.' : ''
    return `it is for ${formats[0] === 'glb' ? 'a 3D model (glb)' : listWords(formats)}.${instead}`
  }
  if (key === 'quality' && CLIPS.includes(format) && typeof options.quality === 'number') return 'a clip takes "medium", "high" or "very-high".'
  if (key === 'quality' && PICTURES.includes(format) && typeof options.quality === 'string') return 'a picture takes a number from 0 to 1.'
  if (key === 'scale' && PICTURES.includes(format) && (options.width !== undefined || options.height !== undefined)) return `the size is taken from ${SIZE_FROM[format]}.`
  return null
}

/** The keys of an export that one sentence names together: "options.mode" and "options.view". */
const keysSaid = (keys: readonly string[]): string => listWords(keys.map((key) => `"options.${key}"`))

/** The sentence on the options of a picture that were sent for a file that is none (`NO_PICTURE`), in a list: empty where none was sent, and for a file of any other format. */
export function pictureOptionsUnused(options: ExportRequestOptions, format: ExportFormat): string[] {
  const holds = NO_PICTURE[format]
  const sent = OF_A_PICTURE.filter((key) => options[key] !== undefined && !(key === 'labelMode' && format === 'json'))
  return holds === undefined || sent.length === 0 ? [] : [`${keysSaid(sent)} changed nothing: ${holds}`]
}

/** What `optionsUnused` says of names asked for a picture of the flat view: a caller that asked for none, and turns them by itself, takes it out of what was said. */
export const NAMES_OF_THE_FLAT_VIEW = `"options.labelMode" changed nothing: ${FLAT_NAMES}`

/** The sentences for this export of `doc`, the diagram that the file is of with the settings of its drawing; none where every option did something. */
export function optionsUnused(options: ExportRequestOptions, what: ExportWhat, format: ExportFormat, doc: ArchDocument): string[] {
  const said: string[] = []
  const unused = (key: string, why: string): number => said.push(`"options.${key}" changed nothing: ${why}`)
  for (const key of Object.keys(options)) {
    if (options[key] === undefined || OPTION_KEYS.includes(key)) continue
    const [near] = closest(key, OPTION_KEYS, 1)
    if (near !== undefined) said.push(`There is no option ${JSON.stringify(key)}, so it changed nothing. Did you mean "${near}"?`)
  }
  if (what === 'recording') return said
  for (const key of Object.keys(TAKEN_BY)) {
    const why = options[key] === undefined ? null : notTaken(key, options, format)
    if (why !== null) unused(key, why)
  }
  if (NO_PICTURE[format] !== undefined) return [...said, ...pictureOptionsUnused(options, format)]
  if (options.theme !== undefined) unused('theme', 'the colours are those of the drawing. setSettings turns them, with "palette": "dark" or a "background".')
  if (what !== 'diagram') return said
  const picture = { mode: options.mode, camera: options.view, views: doc.views }
  const flat = isFlatView(picture)
  const flatProjection = options.projection !== undefined && flat && cameraDrawsFile(what, format, options.includeView)
  if (flatProjection) unused('projection', flatHasNone(options, format))
  if (!showsTheView(what, format, options.includeView, picture)) {
    // A flat file is what the flat view was asked for, and a model what the 3D view was. Those with one reason are named together.
    const asAsked = options.mode === (format === 'glb' ? '3d' : '2d')
    const named = OF_THE_VIEW.filter((key) => options[key] !== undefined && !(key === 'mode' && asAsked) && !(key === 'projection' && flatProjection) && (TAKEN_BY[key]?.includes(format) ?? true))
    const reasons = new Set(named.map((key) => noView(key, options, format)))
    for (const reason of reasons) said.push(`${keysSaid(named.filter((key) => noView(key, options, format) === reason))} changed nothing: ${reason}`)
    if (options.labelMode !== undefined && format !== 'glb') unused('labelMode', FLAT_NAMES)
  } else {
    // The picture that a PDF opens with is turned by a camera on purpose: its pages are flat all the same.
    if (options.mode === '2d' && !flat && format !== 'pdf') unused('mode', 'a camera is of the 3D view, so this is not the flat picture. Leave "options.view" out for the flat view from above.')
    if (options.labelMode !== undefined && flat) unused('labelMode', FLAT_NAMES)
    if (options.labelMode === 'flat' && !flat && cameraStandsNamesUp(options.view, doc.views)) {
      said.push('The names stand up all the same: a camera that looks down by less than 20 degrees stands every name up, whatever "options.labelMode" says.')
    }
  }
  if (options.layerNames === true && drawnFlat(what, format, picture) && !liesApart(doc)) unused('layerNames', 'a flat drawing names its layers only where they are laid apart, which "options.layersApart" does.')
  return said
}
