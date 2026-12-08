import type { ID } from '../../model/types'
import { usePicture } from './usePicture'

interface DiagramPictureProps {
  /** A diagram inside the document. */
  diagramId: ID
  /** What the picture shows, in words, for whoever cannot see it. */
  alt: string
  /** The reader's own box for it, twice as wide as it is high: the picture fills it. */
  className: string
}

/**
 * The small picture of a diagram inside the document (./picture.ts), as a picture of the page: an `<img>`, never
 * markup of the page, so that nothing a person's file holds (a name, artwork, a picture) is read as part of the
 * page. Until the picture is there its box stands empty, at its size.
 */
export function DiagramPicture({ diagramId, alt, className }: DiagramPictureProps) {
  const address = usePicture(diagramId)
  return address ? <img className={className} src={address} alt={alt} draggable={false} /> : <span className={className} />
}
