import { packArtwork } from '../../art'
import { CONCEPT_GROUPS, conceptById } from '../../model/defaults'
import { ArtIcon } from '../rail/ArtIcon'
import { libraryEntries } from '../rail/library'
import { ShapeIcon } from '../rail/ShapeIcon'

/** How large the small picture of an item is, in pixels: beside an offer's word and beside a row of the menu. */
const SIZE = 18

/** The small picture of a concept, as the rail's row draws it in the shape theme `theme`; nothing for a concept the library does not have. */
export function Picture({ concept, theme }: { concept: string; theme: string }) {
  const spec = conceptById(concept)
  if (!spec) return null
  const [entry] = libraryEntries([spec], CONCEPT_GROUPS, theme)
  const artwork = packArtwork(entry.art)
  return <span className="offers__picture">{artwork ? <ArtIcon artwork={artwork} size={SIZE} /> : <ShapeIcon kind={entry.kind} fill={entry.fill} size={SIZE} />}</span>
}
