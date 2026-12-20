import { isOutsideSet, isShapeTheme, shapeThemes } from '../../../art/registry'
import type { ShapeTheme } from '../../../art/registry'
import { knownById, takenOut } from '../../../extend/known'
import { shapeThemeOf } from '../../../model/themes'
import type { ArchDocument } from '../../../model/types'
import { TAB_PACKS } from '../../settings/words'

/**
 * What the app says of the set a drawing is in while that set is AWAY: the one row more in a chooser of shape
 * themes, and the one sentence a person is told. Pure (no React, no store): the View menu's model reads it as
 * the rail's select and the diagram's properties do.
 *
 * A drawing in a set from outside the build stays in its set while the set is switched off, offered and not
 * added yet, taken out, or not in this app (src/art/registry.ts; `shapeThemeOf`). A chooser then names the set,
 * ticked, so that a person sees what the drawing is drawn in and that Icon tiles stand in. The row is offered
 * to no other drawing, and choosing it changes nothing: a set that is not there cannot be chosen.
 */

/** Where a set that is away stands, in the three places it is said: its name, its row, the notice. */
interface Away {
  /** The set's name where the shelf knows one, else its id. */
  name: string
  /** After the name in a chooser's row: "Blueprint (switched off)". */
  row: string
  /** In the notice: "..., which is switched off: ...". */
  which: string
  /** How the set comes back, as a sentence. */
  wayBack: string
}

/**
 * The folder of the pack that would bring a set of this id from outside: what follows "x-" in it. As
 * `packOfSetId` (src/extend/packs/packIconSet.ts) answers, which is not read here: the check of a set would
 * come into the first download with it.
 */
const packFolderOf = (themeId: string): string => themeId.slice('x-'.length)

/**
 * How a set comes back that this app knows nothing of. It came by one of two roads, and its id does not say
 * which: with a pack, whose folder the id names, or as an icon set that a person added.
 */
function waysBack(themeId: string): string {
  return ` It comes back when the pack "${packFolderOf(themeId)}" is installed (Settings, ${TAB_PACKS}) or it is added as an icon set (File, Extensions).`
}

/** How the shelf knows a set that is away, or null for a set that is there, for Classic and for the seven. */
function awayState(themeId: string): Away | null {
  if (!isOutsideSet(themeId) || isShapeTheme(themeId)) return null
  const extension = knownById(themeId)?.extension
  if (extension && extension.kind === 'icons') {
    return extension.accepted
      ? { name: extension.name, row: 'switched off', which: 'is switched off', wayBack: ' File, Extensions switches it on.' }
      : { name: extension.name, row: 'offered, not added yet', which: 'is offered and not added yet', wayBack: ' File, Extensions adds it.' }
  }
  const gone = takenOut().find((entry) => entry.id === themeId && entry.kind === 'icons')
  if (gone) return { name: gone.name, row: 'taken out', which: 'was taken out', wayBack: ' File, Extensions puts it back.' }
  return { name: themeId, row: 'not in this app', which: 'is not in this app', wayBack: waysBack(themeId) }
}

/**
 * A set's name as a person knows it, there or away: its row's where it is there; the shelf's, or the one it was
 * taken out with, while it is away; its id where this app knows nothing of it.
 */
export function setName(themeId: string): string {
  return shapeThemes().find((theme) => theme.id === themeId)?.name ?? awayState(themeId)?.name ?? themeId
}

/** The row a chooser shows for the set a drawing is in while that set is away; null for a set that is there. */
export function awaySet(themeId: string): ShapeTheme | null {
  const away = awayState(themeId)
  if (!away) return null
  return { id: themeId, name: `${away.name} (${away.row})`, description: 'This diagram is drawn in it. Icon tiles stand in for its pictures until it is back.' }
}

/** The sets a chooser lists for a drawing in `themeId`: those that are there, with the drawing's own before Classic shapes while it is away. */
export function chooserSets(themeId: string): readonly ShapeTheme[] {
  const sets = shapeThemes()
  const away = awaySet(themeId)
  return away ? [...sets.slice(0, -1), away, ...sets.slice(-1)] : sets
}

/**
 * What a person is told of a diagram whose set is away, or null for a diagram whose set is there: "This diagram
 * is drawn in the icon set "Blueprint", which is switched off: Icon tiles stand in. File, Extensions switches
 * it on." Where this app knows nothing of the set, the sentence names both ways back: its pack, and adding it.
 */
export function awayNotice(doc: ArchDocument): string | null {
  const away = awayState(shapeThemeOf(doc))
  return away ? `This diagram is drawn in the icon set "${away.name}", which ${away.which}: Icon tiles stand in.${away.wayBack}` : null
}
