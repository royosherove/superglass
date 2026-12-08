import { packArtwork } from '../../art'
import { conceptAdded } from '../../commands/defs/insert'
import { ArtIcon } from './ArtIcon'
import { awsRowArt } from './awsRowArt'
import { useShapeTheme } from './themes'

/** The side of a picture on a row of the list of commands, in px: the room a row keeps before its title. */
const ROW_PICTURE = 16

export interface AwsRowSignProps {
  /** The id of the row's command. */
  commandId: string
  /** The colour of the chip the row shows where it has no picture. */
  colour: string
}

/**
 * What stands before the title of a row of the list of commands that has a colour: AWS's own picture of the
 * shape the row adds, where `awsRowArt` names one, else the chip of that colour as every such row has it.
 */
export function AwsRowSign({ commandId, colour }: AwsRowSignProps) {
  const themeId = useShapeTheme()
  const art = awsRowArt(conceptAdded(commandId), themeId)
  const artwork = art === null ? null : packArtwork(art)
  return artwork ? <ArtIcon artwork={artwork} size={ROW_PICTURE} /> : <span className="palette__swatch" style={{ background: colour }} />
}
