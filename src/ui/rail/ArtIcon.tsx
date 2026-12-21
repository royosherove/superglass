import { memo } from 'react'
import { artDataUrl, artSvg, holdsRun } from '../../art'
import type { Artwork } from '../../art'

export interface ArtIconProps {
  artwork: Artwork
  /** Rendered length of the artwork's longer side, in px. The picture sits in the middle of a square box this big. */
  size: number
  className?: string
}

/**
 * An artwork as it is drawn at one size: its markup, or the address of an image of it where a fill of it runs
 * from one colour to the next. Laid as markup, two such pictures of one page would both name a run `g1` and the
 * second would wear the run of the first; an image keeps its names to itself.
 */
type Drawn = { markup: string } | { image: string }

/** Each artwork at each size it has been drawn at: the library shows the same pictures again and again. */
const drawn = new WeakMap<Artwork, Map<number, Drawn>>()

function drawnAt(artwork: Artwork, size: number): Drawn {
  let sizes = drawn.get(artwork)
  if (!sizes) {
    sizes = new Map()
    drawn.set(artwork, sizes)
  }
  let picture = sizes.get(size)
  if (picture === undefined) {
    const markup = artSvg(artwork, { size })
    picture = holdsRun(markup) ? { image: artDataUrl(artwork, { size }) } : { markup }
    sizes.set(size, picture)
  }
  return picture
}

/**
 * A shape's artwork as a small picture: the drawing the diagram shows from above, in the artwork's own colours.
 * The markup is the art module's canonical rendering of parsed artwork (only the format's own elements and
 * attributes, nothing from the file as written), which is what makes it safe to put in the page as it is.
 * A picture with a fill that runs from one colour to the next is an image of the same size instead.
 * Decorative: name it elsewhere.
 */
export const ArtIcon = memo(function ArtIcon({ artwork, size, className }: ArtIconProps) {
  const picture = drawnAt(artwork, size)
  const box = { className: className ? `art-icon ${className}` : 'art-icon', style: { width: size, height: size } }
  if ('markup' in picture) return <span {...box} aria-hidden="true" dangerouslySetInnerHTML={{ __html: picture.markup }} />
  return (
    <span {...box} aria-hidden="true">
      <img src={picture.image} alt="" draggable={false} />
    </span>
  )
})
