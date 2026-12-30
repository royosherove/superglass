import { closest } from '../src/api/fields'
import { liesApart } from '../src/model/layersApart'
import { listWords } from '../src/model/listWords'
import type { ArchDocument } from '../src/model/types'
import { cameraDrawsFile, cameraStandsNamesUp, drawnFlat, isFlatView } from './pictureNames'
import type { ExportFormat, ExportRequestOptions, ExportWhat } from './render'

/**
 * The options of an export that change nothing in the file that was asked: a sentence for each, said with the file by
 * the command and by the tools. Each names the option as the API takes it ("options.theme"), which every door turns
 * into its own word, and where there is one the way to what was wanted. An option that does what it says, and one that
 * is refused, is not here.
 */

/** The formats that are texts or the drawing itself: no look is asked of them. */
const NO_PICTURE: readonly ExportFormat[] = ['json', 'md', 'yaml']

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

/** The options that an export has, by their keys: a key that is none of them and is near one was meant as that one. */
const OPTION_KEYS: readonly string[] = [
  ...Object.keys(TAKEN_BY),
  ...['mode', 'view', 'theme', 'settle', 'timeout'],
  ...['what', 'diagram', 'layer', 'shapes', 'only', 'phase', 'labelMode', 'layerNames', 'layersApart', 'projection', 'runNumbers'],
  ...['scenario', 'beat', 'time', 'part', 'whatIf', 'lens', 'work', 'movie', 'second', 'steps', 'run', 'scenarioName'],
  ...['sheetsOfOneSize', 'layerIds', 'take', 'script', 'hover', 'pointer', 'canvasTools'],
]

/** Why an option of `TAKEN_BY` changes nothing in a file of this format, with the option to use in its place where there is one; null where it is taken. */
function notTaken(key: string, options: ExportRequestOptions, format: ExportFormat): string | null {
  const formats = TAKEN_BY[key]
  if (!formats.includes(format)) {
    const size = OF_THE_SIZE.includes(key) ? SIZE_FROM[format] : undefined
    const instead = size !== undefined ? ` Size this file with ${size}.` : key === 'sheets' && !NO_PICTURE.includes(format) ? ' setSettings "showLayerPlanes": false hides the layer sheets.' : ''
    return `it is for ${formats[0] === 'glb' ? 'a 3D model (glb)' : listWords(formats)}.${instead}`
  }
  if (key === 'quality' && CLIPS.includes(format) && typeof options.quality === 'number') return 'a clip takes "medium", "high" or "very-high".'
  if (key === 'quality' && PICTURES.includes(format) && typeof options.quality === 'string') return 'a picture takes a number from 0 to 1.'
  if (key === 'scale' && PICTURES.includes(format) && (options.width !== undefined || options.height !== undefined)) return `the size is taken from ${SIZE_FROM[format]}.`
  return null
}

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
  if (NO_PICTURE.includes(format)) return said
  if (format === 'svg' && options.mode === '3d') unused('mode', 'an SVG is flat, seen from above. A picture (png) has the 3D view.')
  if (format === 'svg' && options.view !== undefined) unused('view', 'an SVG is flat, seen from above. A picture (png) has a camera.')
  if (options.theme !== undefined) unused('theme', 'the colours are those of the drawing. setSettings turns them, with "palette": "dark" or a "background".')
  if (what !== 'diagram') return said
  const picture = { mode: options.mode, camera: options.view, views: doc.views }
  if (cameraDrawsFile(what, format, false)) {
    if (options.labelMode !== undefined && isFlatView(picture)) unused('labelMode', 'the flat view draws every name as the drawing has it. It is for the 3D view.')
    if (options.labelMode === 'flat' && !isFlatView(picture) && cameraStandsNamesUp(options.view, doc.views)) {
      said.push('The names stand up all the same: a camera that looks down by less than 20 degrees stands every name up, whatever "options.labelMode" says.')
    }
  }
  if (options.layerNames === true && drawnFlat(what, format, picture) && !liesApart(doc)) unused('layerNames', 'a flat drawing names its layers only where they are laid apart, which "options.layersApart" does.')
  return said
}
