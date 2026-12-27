import { isOfficialArt } from '../../art'
import { officialPictureOf, officialSetOf } from '../../art/official/loader'
import { conceptById, conceptLook } from '../../model/defaults'

/**
 * The picture of AWS's own that stands on a row of the list of commands: the one a new shape of the concept
 * wears in the drawing's icon set, by its id in the registry of pictures. The row then shows what a click
 * places, where a chip says only the colour of the plain shape.
 *
 * Null for a concept that wears no picture of AWS's (the row then asks `productRowArt` and else keeps its
 * chip), in an icon set with no pictures (the shape placed there is the plain one), and for a picture the page
 * does not start with: drawing that one would fetch its whole set, and typing into the list fetches nothing.
 */
export function awsRowArt(conceptId: string | undefined, themeId: string): string | null {
  const concept = conceptId === undefined ? undefined : conceptById(conceptId)
  if (!concept) return null
  const picture = officialPictureOf(concept.id)
  if (picture === undefined || officialSetOf(picture) !== undefined) return null
  const art = conceptLook(concept, themeId).art
  return art !== undefined && isOfficialArt(art) ? art : null
}
