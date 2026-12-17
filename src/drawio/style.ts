import { LOOKS_NOT_CARRIED } from './limits'

/** What a style says of the outline of a shape. */
export type Outline = 'plain' | 'ellipse' | 'diamond' | 'picture' | 'icon' | 'group' | 'other'

/** What is read of a cell's style. */
export interface Style {
  outline: Outline
  /** A plain outline with rounded corners. */
  rounded: boolean
  /** The label is HTML. */
  html: boolean
  /** A connector with no arrow at its end. */
  noArrow: boolean
  /** It sets a look that is not carried and that a person would miss. */
  looksNotCarried: boolean
  /** It says `locked=1`, which is asked of a layer alone. */
  locked: boolean
}

export const NO_STYLE: Style = { outline: 'plain', rounded: false, html: false, noArrow: false, looksNotCarried: false, locked: false }

/** The values by which a style says that a look is off. */
const OFF = ['', '0', 'none']

/** The arrowhead at a connector's end where the file names none, which a diagram draws as its own arrow. */
const USUAL_ARROW = 'classic'
const NO_ARROW = 'none'

const ICON_SET = 'mxgraph.'

function outlineOf(name: string, picture: boolean): Outline {
  if (picture || name === 'image') return 'picture'
  if (name.startsWith(ICON_SET)) return 'icon'
  switch (name) {
    case '':
      return 'plain'
    case 'ellipse':
    case 'doubleEllipse':
      return 'ellipse'
    case 'rhombus':
      return 'diamond'
    case 'group':
      return 'group'
    default:
      return 'other'
  }
}

/**
 * A style, which is words and `key=value` pairs between semicolons. The outline is what `shape` names, or else the
 * first word. Of a picture nothing but that it is one is read. `whole` false: the text was cut or lost a reference,
 * and is read up to its last whole key.
 */
export function styleOf(text: string, whole: boolean): Style {
  const style = { ...NO_STYLE }
  let word = ''
  let shape = ''
  let picture = false
  for (const entry of (whole ? text : text.slice(0, text.lastIndexOf(';') + 1)).split(';')) {
    const cut = entry.indexOf('=')
    const key = (cut < 0 ? entry : entry.slice(0, cut)).trim()
    const value = cut < 0 ? '' : entry.slice(cut + 1).trim()
    if (cut < 0) word ||= key
    else if (key === 'shape') shape = value
    else if (key === 'image') picture = true
    else if (key === 'rounded') style.rounded = value === '1'
    else if (key === 'html') style.html = value === '1'
    else if (key === 'locked') style.locked = value === '1'
    else if (key === 'endArrow') {
      style.noArrow = value === NO_ARROW
      if (value !== NO_ARROW && value !== USUAL_ARROW) style.looksNotCarried = true
    } else if ((LOOKS_NOT_CARRIED as readonly string[]).includes(key) && !OFF.includes(value)) style.looksNotCarried = true
  }
  style.outline = outlineOf(shape || word, picture)
  return style
}
