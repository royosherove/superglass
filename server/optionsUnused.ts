import { closest } from '../src/api/fields'
import { liesApart } from '../src/model/layersApart'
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

/** The options that a 3D model alone takes, each with what is said of it after "it is for a 3D model". */
const OF_A_MODEL: Readonly<Record<string, string>> = {
  sheets: ' setSettings "showLayerPlanes": false hides the layer sheets.',
  labels: '',
  base: '',
}

/** The options that an export has, by their keys: a key that is none of them and is near one was meant as that one. */
const OPTION_KEYS: readonly string[] = [
  ...['mode', 'view', 'viewport', 'theme', 'settle', 'timeout', 'width', 'height', 'scale', 'quality', 'background', 'framing'],
  ...['what', 'diagram', 'layer', 'shapes', 'only', 'phase', 'labelMode', 'layerNames', 'layersApart', 'projection', 'runNumbers'],
  ...['scenario', 'beat', 'time', 'part', 'whatIf', 'lens', 'work', 'movie', 'second', 'steps', 'run', 'scenarioName', 'fps', 'duration', 'motion'],
  ...['includeView', 'perLayer', 'includeSubDiagrams', 'title', 'slideTitles', 'fontFace', 'pageSize', 'embedFont', 'padding'],
  ...['sheets', 'sheetsOfOneSize', 'labels', 'base', 'layerIds', 'take', 'script', 'hover', 'pointer', 'canvasTools'],
]

/** The sentences for this export of `doc`, the diagram that the file is of with the settings of its drawing; none where every option did something. */
export function optionsUnused(options: ExportRequestOptions, what: ExportWhat, format: ExportFormat, doc: ArchDocument): string[] {
  const said: string[] = []
  const unused = (key: string, why: string): number => said.push(`"options.${key}" changed nothing: ${why}`)
  for (const key of Object.keys(options)) {
    if (options[key] === undefined || OPTION_KEYS.includes(key)) continue
    const [near] = closest(key, OPTION_KEYS, 1)
    if (near !== undefined) said.push(`There is no option ${JSON.stringify(key)}, so it changed nothing. Did you mean "${near}"?`)
  }
  if (what === 'recording' || NO_PICTURE.includes(format)) return said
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
  if (format !== 'glb') for (const [key, instead] of Object.entries(OF_A_MODEL)) if (options[key] !== undefined) unused(key, `it is for a 3D model (glb).${instead}`)
  return said
}
