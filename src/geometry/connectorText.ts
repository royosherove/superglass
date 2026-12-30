import { typeInHand } from '../look/brandType'
import type { Rect2 } from '../model/geometry'
import { CONNECTOR_TEXT_SIZE } from '../model/textSize'
import type { Vec3 } from '../model/types'

/** Connector labels at the usual size of their text: height of the text and width of an average character, in world units. */
const EDGE_LABEL = { height: 16, character: 6.2, padding: 6 }

/**
 * Where a connector's label is drawn at a size of text, as a rectangle on the page; null for a connector
 * without one. The text grows and shrinks with its size; the room round it stays. The check holds it against
 * the shapes, and the laying of bundles against the same before it moves a text. In the font of a brand it is as
 * wide as its letters.
 */
export function labelBox(text: string, at: Vec3, fontSize: number): Rect2 | null {
  const label = text.trim()
  if (label === '') return null
  const scale = fontSize / CONNECTOR_TEXT_SIZE
  const type = typeInHand()
  const usual = EDGE_LABEL.character * scale
  const width = type ? [...label].reduce((sum, char) => sum + (type.advance(char.codePointAt(0)!, false) ?? usual / fontSize) * fontSize, 0) : label.length * usual
  const half = width / 2 + EDGE_LABEL.padding
  const height = EDGE_LABEL.height * scale
  return { minX: at.x - half, maxX: at.x + half, minZ: at.z - height / 2, maxZ: at.z + height / 2 }
}
