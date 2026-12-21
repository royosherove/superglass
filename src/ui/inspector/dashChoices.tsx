import type { DashStyle } from '../../model/types'
import type { SegmentedOption } from '../kit'
import { DashGlyph } from './glyphs'
import { DASH_STYLES } from './options'

/** A segmented control shows nothing as chosen when it is given a value none of its options has: the dashes of items that differ. */
export const NO_DASH_CHOSEN = ''

/** The three dashes as pictures, in the one order they stand in everywhere: the row of a connector, the bar over it and the row of a zone. */
export const DASH_OPTIONS: Array<SegmentedOption<DashStyle | typeof NO_DASH_CHOSEN>> = DASH_STYLES.map(({ value, label }) => ({
  value,
  title: label,
  icon: <DashGlyph dash={value} />,
}))
