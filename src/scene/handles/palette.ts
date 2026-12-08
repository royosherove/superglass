import { isDark, mix, selectionColor } from '../../model/colors'
import type { Color } from '../../model/types'

/** Colours of the handles for a given scene background. */
export interface HandlePalette {
  /** Frame, stems and handle borders: the scene's selection colour. */
  line: Color
  /** Inside of a handle: chosen against `line`, so the pair reads on any shape colour underneath. */
  fill: Color
  /** Thin dark / light edge drawn behind arrows so they do not vanish over a shape of the same colour. */
  halo: Color
  /** Axis colours of the gizmo: X red, Y green, Z blue, as in every 3D package. */
  x: Color
  y: Color
  z: Color
  /**
   * The colour of an arrow while it is in use. On a dark scene the active axis turns yellow, as 3D packages do;
   * yellow would wash out on a light scene, so there the arrow takes a deeper shade of its own colour.
   */
  lit: (color: Color) => Color
}

type Fixed = Omit<HandlePalette, 'line'>

const ON_DARK: Fixed = {
  fill: '#0b1728',
  halo: '#07101d',
  x: '#ff6259',
  y: '#4fd66b',
  z: '#4aa3ff',
  lit: () => '#ffe74a',
}

const ON_LIGHT: Fixed = {
  fill: '#ffffff',
  halo: '#ffffff',
  x: '#e2352b',
  y: '#1f9d3f',
  z: '#1479e0',
  lit: (color) => mix(color, '#000000', 0.35),
}

export function handlePalette(background: Color): HandlePalette {
  return { ...(isDark(background) ? ON_DARK : ON_LIGHT), line: selectionColor(background) }
}
