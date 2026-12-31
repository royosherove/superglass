import { checkSteps } from '../src/api/checkBound'
import { asksClearest, CLEAREST, CLEAREST_STEPS_AT_MOST, clearestSaid, clearestView, faultsFrom, hiddenSaid, lookedFrom, UNASKED_STEPS_AT_MOST, usualStandsSaid } from '../src/api/clearestView'
import type { ArchDocument } from '../src/model/types'
import { isFlatView, savedViewAsked, showsTheView } from './pictureNames'
import type { ExportRequestOptions } from './render'

/** The camera "clearest" of a picture: where it stands is reckoned here (src/api/clearestView.ts), so that the page is handed a camera like any other. */

/** A drawing of more shapes and connectors is not reckoned for a picture that did not ask for that camera. */
const LOOKED_AT_UNASKED = 1000

/** What the page draws, and what whoever asked is told of the camera. */
export interface CameraTaken {
  doc: ArchDocument
  options: ExportRequestOptions
  said?: string
  /** From where it looks, in a few words, where the camera "clearest" was asked. */
  seenFrom?: string
}

/**
 * The drawing with the camera "clearest" as a saved view, where a picture asks for it. A picture from the usual or a
 * saved view that hides more than that camera would is as it was, and names the camera. `closeUp`: the picture is not
 * of the whole diagram, or is of a run. `doc`: the diagram that is drawn, with its names as the picture has them.
 * `stage`: the size of the page that draws it. The page chooses there which names stand on plates, and a file of
 * any other size or shape is that stage fitted into it: so it is the stage that is reckoned with, never the file.
 * `most`: the steps that one look may take, for the camera "clearest" and for a picture that did not ask for it.
 */
export function cameraTaken(doc: ArchDocument, what: string, format: string, options: ExportRequestOptions, closeUp: boolean, stage: { width: number; height: number }, most = { asked: CLEAREST_STEPS_AT_MOST, unasked: UNASKED_STEPS_AT_MOST }): CameraTaken {
  const { view, mode, projection, diagram } = options
  const picture = { mode, camera: view, views: doc.views }
  if (!showsTheView(what, format, options.includeView, picture) || isFlatView(picture)) return { doc, options }
  if (asksClearest(view, doc.views)) {
    const taken = clearestView(doc, stage, projection, checkSteps(most.asked))
    if (!taken) return { doc, options: { ...options, view: 'iso' }, said: usualStandsSaid(doc), seenFrom: 'the usual view' }
    return {
      doc: { ...doc, views: [...doc.views, { id: CLEAREST, name: CLEAREST, pose: taken.pose }] },
      options: { ...options, view: CLEAREST },
      said: clearestSaid(taken, typeof diagram === 'string' ? diagram : undefined),
      seenFrom: lookedFrom(taken),
    }
  }
  const usual = view === undefined || (typeof view === 'string' && view.trim().toLowerCase() === 'iso')
  const saved = usual ? undefined : savedViewAsked(view, doc.views)
  if (!(usual || saved) || closeUp || !['png', 'jpeg', 'webp'].includes(format) || Object.keys(doc.nodes).length + Object.keys(doc.edges).length > LOOKED_AT_UNASKED) return { doc, options }
  const here = faultsFrom(saved, doc, stage, projection, checkSteps(most.unasked))
  // Most pictures hide nothing, and are looked at from one side alone.
  const better = here.length > 0 ? clearestView(doc, stage, projection, checkSteps(most.unasked)) : null
  if (!better || better.faults >= here.length) return { doc, options }
  return { doc, options, said: hiddenSaid(here, better) }
}
