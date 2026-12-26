import type { DashStyle } from '../../model/types'
import type { SegmentedOption } from '../kit'
import type { ZoneOutline } from '../../commands/styleOps'
import { BracketsGlyph, DashGlyph } from './glyphs'
import { CORNER_BRACKETS, DASH_STYLES } from './options'

/** A segmented control shows nothing as chosen when it is given a value none of its options has: the dashes of items that differ. */
export const NO_DASH_CHOSEN = ''

/** The three dashes as pictures, in the one order they stand in everywhere: the row of a connector, the bar over it and, as its first three, the row of a zone. */
export const DASH_OPTIONS: Array<SegmentedOption<DashStyle | typeof NO_DASH_CHOSEN>> = DASH_STYLES.map(({ value, label }) => ({
  value,
  title: label,
  icon: <DashGlyph dash={value} />,
}))

/** The pictures of the row of a zone: the three of a line, the same entries, then corner brackets. */
export const ZONE_DASH_OPTIONS: Array<SegmentedOption<ZoneOutline | typeof NO_DASH_CHOSEN>> = [
  ...DASH_OPTIONS,
  { value: CORNER_BRACKETS.value, title: CORNER_BRACKETS.label, icon: <BracketsGlyph /> },
]
