import { isOfficialArt, packArtIds, packArtwork, shapeThemes } from '../../art'
import { CONCEPTS, conceptById, createNode } from '../../model/defaults'
import type { NodeItem } from '../../model/types'
import { awaySet } from '../extend/icons/away'

/** What the panel says and shows about shape themes and about the artwork a shape is made of. */

/** Concepts whose pictures stand for a theme in the panel: well known, and from different corners of a factory. */
export const SAMPLE_CONCEPTS: readonly string[] = ['always-on-agent', 'llm-inference', 'slack', 'pull-request', 'production']

/** The most pictures the strip under the theme field shows. */
const SAMPLE_COUNT = 5

/**
 * True when the theme has a picture of its own for the concept (`own`: the ids that have a file). A picture that
 * stands in where a theme has drawn none (the Icon tiles' one, for a concept with a glyph) is the same in every
 * theme, so it says nothing about this one.
 */
function hasArtwork(own: ReadonlySet<string>, themeId: string, conceptId: string): boolean {
  const id = `${themeId}/${conceptId}`
  return own.has(id) && packArtwork(id) !== null
}

/**
 * A few concept shapes as a theme draws them, for the strip under the theme field.
 *
 * A theme with pictures shows pictures only: the well-known concepts it has one for, and when it lacks some of
 * those, others of its own in their place. The classic theme has no pictures at all, so it shows the same
 * well-known concepts as the basic shapes they are there.
 */
export function themeSamples(themeId: string): NodeItem[] {
  const own = new Set(packArtIds())
  const ids = SAMPLE_CONCEPTS.filter((id) => hasArtwork(own, themeId, id))
  for (const concept of CONCEPTS) {
    if (ids.length >= SAMPLE_COUNT) break
    if (!ids.includes(concept.id) && hasArtwork(own, themeId, concept.id)) ids.push(concept.id)
  }
  const shown = ids.length > 0 ? ids : SAMPLE_CONCEPTS.filter((id) => conceptById(id) !== undefined)
  return shown.map((id) => createNode({ id: `sample:${id}`, layerId: '', concept: id, theme: themeId }))
}

/** Where the artwork of a shape comes from, in a few words. */
export function artworkSource(node: Pick<NodeItem, 'art' | 'artSvg'>): string {
  if (node.artSvg) return 'Its own picture'
  if (isOfficialArt(node.art)) return "AWS's own icon" // the same picture in every shape theme, never the theme's
  const themeId = node.art?.split('/')[0]
  const theme = shapeThemes().find((t) => t.id === themeId)
  const away = themeId ? awaySet(themeId) : null
  return theme ? `From the ${theme.name} theme` : away ? `From ${away.name}: Icon tiles stand in` : 'A built-in picture'
}
