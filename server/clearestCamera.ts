import { checkSteps } from '../src/api/checkBound'
import { asksClearest, CLEAREST, CLEAREST_STEPS_AT_MOST, clearestSaid, clearestView, hiddenSaid, hidesThere, LOW_VIEW, lookedFrom, readFrom, UNASKED_STEPS_AT_MOST, usualStandsSaid } from '../src/api/clearestView'
import { namesStandLow } from '../src/api/hiddenIn3d'
import type { ClearestView } from '../src/api/clearestView'
import { poseOfCamera } from '../src/api/fittedScale'
import { awayFrom, isLow } from '../src/api/pictureEye'
import type { NamesTaken } from '../src/api/smallNames'
import type { ArchDocument } from '../src/model/types'
import { isFlatView, isLevelCamera, namesLie, savedViewAsked, showsTheView } from './pictureNames'
import type { ExportRequestOptions } from './render'

/** The camera "clearest" of a picture: where it stands is reckoned here (src/api/clearestView.ts), so that the page is handed a camera like any other. */

/** A drawing of more shapes and connectors is not reckoned for a picture that did not ask for the clearest camera. */
const LOOKED_AT_UNASKED = 1000
export const tooLargeUnasked = ({ nodes, edges }: ArchDocument): boolean => Object.keys(nodes).length + Object.keys(edges).length > LOOKED_AT_UNASKED

/** What the page draws, and what whoever asked is told of the camera. */
export interface CameraTaken {
  doc: ArchDocument
  options: ExportRequestOptions
  said?: string
  /** From where it looks, in a few words, where the camera "clearest" was asked. */
  seenFrom?: string
  /** The names that are too small to read as they lie, of a picture of the whole diagram. */
  names?: NamesTaken
  /** Where it looks from so low that no name is judged. */
  low?: LowCamera
}

/** What is looked for behind a picture from a low camera, only where letters of it are too small to read. */
export interface LowCamera {
  /** Whether a shape stands before others or before words there: true as well where the drawing is too large to look. */
  hides: () => boolean
  /** The clearest view of the same drawing. */
  clearest: () => ClearestView | null
}

/** The files that a sentence on what cannot be read is said of. */
const PICTURES = ['png', 'jpeg', 'webp']

/**
 * The drawing with the camera "clearest" as a saved view, where a picture asks for it. A picture from the usual or a
 * saved view that hides more than that camera would is as it was, and names the camera; so does one from so low that
 * no name is judged. `closeUp`: the picture is not
 * of the whole diagram, or is of a run. `doc`: the diagram that is drawn, with its names as the picture has them.
 * `stage`: the size of the page that draws it. The page chooses there which names stand on plates, and a file of
 * any other size or shape is that stage fitted into it: so it is the stage that is reckoned with, never the file.
 * `most`: the steps that one look may take, for the camera "clearest" and for a picture that did not ask for it.
 */
export function cameraTaken(doc: ArchDocument, what: string, format: string, options: ExportRequestOptions, closeUp: boolean, stage: { width: number; height: number }, most = { asked: CLEAREST_STEPS_AT_MOST, unasked: UNASKED_STEPS_AT_MOST }): CameraTaken {
  const { view, mode, projection, diagram } = options
  const picture = { mode, camera: view, views: doc.views }
  if (!showsTheView(what, format, options.includeView, picture) || isFlatView(picture)) return { doc, options }
  // Where every name was asked to lie there are no plates, and the small names are not told apart here.
  const plates = !namesLie(options.labelMode, picture, doc)
  if (asksClearest(view, doc.views)) {
    const taken = clearestView(doc, stage, projection, checkSteps(most.asked), plates)
    if (!taken) return { doc, options: { ...options, view: 'iso' }, said: usualStandsSaid(doc), seenFrom: 'the usual view' }
    return {
      doc: { ...doc, views: [...doc.views, { id: CLEAREST, name: CLEAREST, pose: taken.pose }] },
      options: { ...options, view: CLEAREST },
      said: clearestSaid(taken, typeof diagram === 'string' ? diagram : undefined),
      seenFrom: lookedFrom(taken),
      ...(closeUp || !plates ? {} : { names: { ...taken, clearest: () => taken } }),
    }
  }
  const usual = view === undefined || (typeof view === 'string' && view.trim().toLowerCase() === 'iso')
  const saved = usual ? undefined : savedViewAsked(view, doc.views)
  if (!PICTURES.includes(format)) return { doc, options }
  const from = isLevelCamera(view) || saved ? poseOfCamera(doc, String(view), projection, stage) : null
  if (from && isLow(awayFrom(from))) {
    const large = tooLargeUnasked(doc)
    const low: LowCamera = {
      hides: () => large || hidesThere(doc, from, stage, checkSteps(most.unasked)),
      clearest: () => (large ? null : clearestView(doc, stage, projection, checkSteps(most.unasked), plates)),
    }
    return { doc, options, low, ...(closeUp || !namesStandLow(doc, from) ? {} : { said: LOW_VIEW }) }
  }
  if (closeUp) return { doc, options }
  if (!(usual || saved) || tooLargeUnasked(doc)) return { doc, options }
  const read = readFrom(saved, doc, stage, projection, checkSteps(most.unasked), plates)
  if (!read) return { doc, options }
  const here = read.faults
  // Most pictures hide nothing, and are looked at from one side alone.
  let looked: ReturnType<typeof clearestView> | undefined
  const clearest = () => (looked === undefined ? (looked = clearestView(doc, stage, projection, checkSteps(most.unasked), plates)) : looked)
  const better = here.length > 0 ? clearest() : null
  const fewer = better && better.faults < here.length ? better : null
  const onPlates = !plates && read.hidesNames
  return { doc, options, ...(plates ? { names: { ...read, clearest } } : {}), ...(fewer || onPlates ? { said: hiddenSaid(here, fewer, onPlates) } : {}) }
}
