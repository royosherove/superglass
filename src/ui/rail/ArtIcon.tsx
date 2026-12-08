import { memo } from 'react'
import { artSvg } from '../../art'
import type { Artwork } from '../../art'

export interface ArtIconProps {
  artwork: Artwork
  /** Rendered length of the artwork's longer side, in px. The picture sits in the middle of a square box this big. */
  size: number
  className?: string
}

/** The markup of each artwork at each size it has been drawn at: the library shows the same pictures again and again. */
const drawn = new WeakMap<Artwork, Map<number, string>>()

function markupOf(artwork: Artwork, size: number): string {
  let sizes = drawn.get(artwork)
  if (!sizes) {
    sizes = new Map()
    drawn.set(artwork, sizes)
  }
  let markup = sizes.get(size)
  if (markup === undefined) {
    markup = artSvg(artwork, { size })
    sizes.set(size, markup)
  }
  return markup
}

/**
 * A shape's artwork as a small picture: the drawing the diagram shows from above, in the artwork's own colours.
 * The markup is the art module's canonical rendering of parsed artwork (only the format's own elements and
 * attributes, nothing from the file as written), which is what makes it safe to put in the page as it is.
 * Decorative: name it elsewhere.
 */
export const ArtIcon = memo(function ArtIcon({ artwork, size, className }: ArtIconProps) {
  return (
    <span
      className={className ? `art-icon ${className}` : 'art-icon'}
      style={{ width: size, height: size }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: markupOf(artwork, size) }}
    />
  )
})
