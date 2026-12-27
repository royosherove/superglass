import { packArtwork } from '../../art'
import { conceptAdded } from '../../commands/defs/insert'
import { ArtIcon } from './ArtIcon'
import { awsRowArt } from './awsRowArt'
import { productRowArt, ROW_PICTURE } from './productRowArt'
import type { RowPicture } from './productRowArt'
import { useShapeTheme } from './themes'

export interface AwsRowSignProps {
  /** The id of the row's command. */
  commandId: string
  /** The colour of the chip the row shows where it has no picture. */
  colour: string
}

/**
 * The drawing that recalls a product's logo, on a square of the colour of its tile. The markup is the art
 * module's rendering of parsed artwork (only the format's own elements and attributes, nothing from a file as
 * written), which is what makes it safe to put in the page as it is. Decorative: the title of the row names it.
 */
function ProductMark({ picture }: { picture: RowPicture }) {
  const { left, top, side } = picture.square
  return (
    <span className="palette__mark" style={{ width: ROW_PICTURE, height: ROW_PICTURE, background: picture.ground }}>
      <svg width={ROW_PICTURE} height={ROW_PICTURE} viewBox={`${left} ${top} ${side} ${side}`} dangerouslySetInnerHTML={{ __html: picture.markup }} />
    </span>
  )
}

/**
 * What stands before the title of a row of the list of commands that has a colour: AWS's own picture of the
 * shape the row adds, where `awsRowArt` names one; else the drawing that recalls the logo of the product the
 * row adds, where `productRowArt` has one that reads at this size; else the chip of that colour.
 */
export function AwsRowSign({ commandId, colour }: AwsRowSignProps) {
  const themeId = useShapeTheme()
  const conceptId = conceptAdded(commandId)
  const art = awsRowArt(conceptId, themeId)
  const artwork = art === null ? null : packArtwork(art)
  if (artwork) return <ArtIcon artwork={artwork} size={ROW_PICTURE} />
  const mark = productRowArt(conceptId, themeId)
  return mark ? <ProductMark picture={mark} /> : <span className="palette__swatch" style={{ background: colour }} />
}
