import type { ArchDocument, NodeStyle } from './types'

/**
 * True where the name of this shape floats: in the 3D view it stands up over its shape and faces the reader, a
 * name on a tag, a text on its own spot. The one answer to that question for whoever draws a name or lays
 * something out around it: the word of the shape where its style says one (`labelMode`), else the setting of
 * the drawing, which says it for every shape without a word of its own.
 */
export function labelFloats(doc: Pick<ArchDocument, 'settings'>, node: { style: Pick<NodeStyle, 'labelMode'> }): boolean {
  return (node.style.labelMode ?? doc.settings.labelMode) === 'billboard'
}

/**
 * True where a name that belongs under its shape, as under a picture or a figure of parts, floats over it instead:
 * where the shape itself says so. The setting of the drawing leaves such a name under its shape, since floating it
 * covers what stands behind.
 */
export function captionFloats(node: { style: Pick<NodeStyle, 'labelMode'> }): boolean {
  return node.style.labelMode === 'billboard'
}
