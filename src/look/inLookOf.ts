import type { ArchDocument, DrawingLook } from '../model/types'
import { keptOf, withKept } from './kept'
import { applyLook, lookGround, LOOKS } from './palette'

/** What the settings may say where the rule of a look can turn a drawing: a look of the list, or none. */
const turns = (look: unknown): look is DrawingLook | undefined => look === undefined || LOOKS.some((one) => one === look)

/** Whether a drawing stands on the canvas colour of a look, in capitals or not. */
const onGround = (doc: ArchDocument, look: DrawingLook): boolean => typeof doc.settings.background === 'string' && doc.settings.background.toLowerCase() === lookGround(look).toLowerCase()

/**
 * The older of two versions of one drawing as the turn to the look of the newer one leaves it, for whoever
 * compares the two: what the look itself wrote is then no difference between them, and what somebody changed
 * besides the turn still is. The very `older` where both say the same look, or where one of them says a look
 * that is none of the list: those are compared as they stand.
 *
 * The canvas becomes the one of the newer look, or comes back from the older one, as the turn lays it. A look
 * that was laid with a canvas colour of its own keeps nothing for the way back: there the zones are reckoned
 * against that colour and the older canvas stays, so that the colour is still a difference. A drawing that
 * stood on the canvas of the look before its turn keeps nothing either: a canvas colour that it was given after
 * the turn reads as one that came with it, and a zone may then be said as changed.
 *
 * Where the newer version keeps a canvas for the way back, the answer keeps the one that the turn of the older
 * version alone leaves to keep: a canvas colour that was set just before the turn is then a difference between
 * the two. Where the newer version keeps none, neither does the answer.
 */
export function inLookOf(older: ArchDocument, newer: ArchDocument): ArchDocument {
  const look = newer.settings.palette
  if (older.settings.palette === look || !turns(older.settings.palette) || !turns(look)) return older
  const own = look !== undefined && newer.settings.paletteOver === undefined && !onGround(newer, look)
  const turn = applyLook(older, look ?? 'none', keptOf(older.settings), own ? newer.settings.background : undefined)
  const { doc } = turn
  const kept = keptOf(newer.settings)
  const laid = kept?.over === undefined ? kept : turn.kept?.over === undefined ? { look: kept.look } : { look: kept.look, over: turn.kept.over }
  return { ...doc, settings: withKept(own ? { ...doc.settings, background: older.settings.background } : doc.settings, laid) }
}
