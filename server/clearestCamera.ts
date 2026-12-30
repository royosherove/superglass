import { asksClearest, CLEAREST, clearestSaid, clearestView, COUNTED, faultsFrom } from '../src/api/clearestView'
import { PICTURE_SIZE } from '../src/api/pictureNames'
import type { ArchDocument } from '../src/model/types'
import { cameraDrawsFile, isFlatView, savedViewAsked } from './pictureNames'
import type { ExportRequestOptions } from './render'

/** The camera "clearest" of a picture: where it stands is reckoned here (src/api/clearestView.ts), so that the page is handed a camera like any other. */

/** A drawing of more shapes and connectors is not reckoned for a picture that did not ask for that camera. */
const LOOKED_AT_UNASKED = 1000

/** What the page draws, and what whoever asked is told of the camera. */
export interface CameraTaken {
  doc: ArchDocument
  options: ExportRequestOptions
  said?: string
}

const pixels = (value: unknown, usual: number): number => (typeof value === 'number' && value > 0 ? value : usual)

/**
 * The drawing with the camera "clearest" as a saved view, where a picture asks for it. A picture from the usual or a
 * saved view that hides more than that camera would is as it was, and names the camera. `closeUp`: the picture is not
 * of the whole diagram, or is of a run. `doc`: the diagram that is drawn, with its names as the picture has them.
 */
export function cameraTaken(doc: ArchDocument, what: string, format: string, options: ExportRequestOptions, closeUp: boolean): CameraTaken {
  const { view, mode, projection, diagram } = options
  if (!cameraDrawsFile(what, format, options.includeView) || isFlatView({ mode, camera: view, views: doc.views })) return { doc, options }
  const frame = { width: pixels(options.width, PICTURE_SIZE.width), height: pixels(options.height, PICTURE_SIZE.height) }
  if (asksClearest(view, doc.views)) {
    const taken = clearestView(doc, frame, projection)
    if (!taken) return { doc, options: { ...options, view: 'iso' } }
    return {
      doc: { ...doc, views: [...doc.views, { id: CLEAREST, name: CLEAREST, pose: taken.pose }] },
      options: { ...options, view: CLEAREST },
      said: clearestSaid(taken, typeof diagram === 'string' ? diagram : undefined),
    }
  }
  const usual = view === undefined || (typeof view === 'string' && view.trim().toLowerCase() === 'iso')
  const saved = usual ? undefined : savedViewAsked(view, doc.views)
  if (!(usual || saved) || closeUp || !['png', 'jpeg', 'webp'].includes(format) || Object.keys(doc.nodes).length + Object.keys(doc.edges).length > LOOKED_AT_UNASKED) return { doc, options }
  const here = faultsFrom(saved, doc, frame, projection)
  // Most pictures hide nothing, and are looked at from one side alone.
  const better = here > 0 ? clearestView(doc, frame, projection) : null
  if (!better || better.faults >= here) return { doc, options }
  return { doc, options, said: `${COUNTED} in this picture: ${here}. With the camera "${CLEAREST}": ${better.faults}.` }
}
