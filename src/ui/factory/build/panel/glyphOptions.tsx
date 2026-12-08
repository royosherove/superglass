import type { WorkKind } from '../../../../model/types'
import type { SelectOption } from '../../../kit'
import { KIND_GLYPHS } from './factoryRows'
import { KindChip } from './fields'

/**
 * The glyphs a tile is offered, as the entries of a select, each on a chip of the tile's colour: what a kind of
 * work chooses its glyph from ("Kinds of work" in the Factory section) and a mark its icon (ui/workMark).
 */
export function glyphOptions(kind: Pick<WorkKind, 'color' | 'glyph'>): Array<SelectOption> {
  const known = KIND_GLYPHS.some((glyph) => glyph.id === kind.glyph)
  // A glyph a file or an agent gave the kind stays in the list, under its own id.
  const all = known ? KIND_GLYPHS : [{ id: kind.glyph, name: kind.glyph }, ...KIND_GLYPHS]
  return all.map((glyph) => ({ value: glyph.id, label: glyph.name, icon: <KindChip kind={{ color: kind.color, glyph: glyph.id }} /> }))
}
