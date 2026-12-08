import { isHexColor } from '../../model/colors'
import type { Color } from '../../model/types'
import { declarations, followed, sheet } from './sheet'

/** The tokens of each theme, as `src/styles/tokens.css` says them. */
const TOKENS = sheet('styles/tokens.css')
export const THEMES = { dark: declarations(TOKENS, "[data-theme='dark']"), light: declarations(TOKENS, "[data-theme='light']") }
export type Theme = keyof typeof THEMES

/** The hex colour a value leads to in a theme. A value that leads to none cannot be measured, so it is an error. */
export function colourOf(theme: Theme, value: string): Color {
  const colour = followed(value, THEMES[theme])
  if (!isHexColor(colour)) throw new Error(`"${value}" leads to no hex colour in the ${theme} theme: "${colour}"`)
  return colour
}
