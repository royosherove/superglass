import type { ArchDocument } from './types'

/**
 * True where the names of a drawing float: in the 3D view each stands up over its shape and faces the reader,
 * a name on a tag, a text on its own spot. The one answer to that question for whoever lays something out
 * around the names: asked of the drawing, whose setting says it for all of its shapes.
 */
export function labelFloats(doc: Pick<ArchDocument, 'settings'>): boolean {
  return doc.settings.labelMode === 'billboard'
}
