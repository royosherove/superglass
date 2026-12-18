import { useMemo } from 'react'
import { artDataUrl, paintedArtwork } from '../../art'
import { useOfficialArt } from '../../art/official/useOfficialArt'
import type { Artwork } from '../../art'
import { nodeFootprint, outlineToPath, personIcon } from '../../geometry/outline'
import { resolveStroke } from '../../model/colors'
import type { Color, NodeItem } from '../../model/types'
import { cx, Tooltip } from '../kit'

/**
 * Small pictures of shapes as they look from above, for the panel: the samples of a shape theme and the
 * artwork a selected shape is made of.
 */

interface PictureProps {
  node: NodeItem
  /** The diagram's background: what the picture is shown on, and what outlines are chosen against. */
  background: Color
  /** Pixels on each side of the square the picture is fitted into. */
  size: number
}

/** Artwork as an image element: its markup never becomes part of the page. */
function ArtImage({ art, fill, size }: { art: Artwork; fill: Color; size: number }) {
  const src = useMemo(() => artDataUrl(art, { fill }), [art, fill])
  return <img className="insp-picture" src={src} width={size} height={size} alt="" draggable={false} />
}

/** A basic shape as its filled outline, with the outline colour the stage gives it on `background`. */
function Silhouette({ node, background, size }: PictureProps) {
  const { width, depth } = node.size
  // A hairline of the same weight whatever the size of the shape.
  const line = (1.25 * Math.max(width, depth, 1)) / size
  const person = node.kind === 'person' ? personIcon(width, depth) : null
  return (
    <svg
      className="insp-picture"
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox={`${-width / 2 - line} ${-depth / 2 - line} ${width + line * 2} ${depth + line * 2}`}
      fill={node.style.fill}
      fillOpacity={node.style.opacity}
      stroke={resolveStroke(node, background)}
      strokeWidth={line}
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {person ? (
        <>
          <circle cx={person.head.cx} cy={person.head.cz} r={person.head.r} />
          <path d={outlineToPath(person.body)} />
        </>
      ) : (
        <path d={outlineToPath(nodeFootprint(node))} />
      )}
    </svg>
  )
}

/** One shape from above: its artwork in its own colours, or its filled outline. Nothing when its artwork is missing. */
export function ShapePicture({ node, background, size }: PictureProps) {
  useOfficialArt() // an official picture that comes after its square is drawn the moment it is there
  if (node.kind !== 'art') return <Silhouette node={node} background={background} size={size} />
  const art = paintedArtwork(node, background)
  return art ? <ArtImage art={art} fill={node.style.fill} size={size} /> : null
}

interface PictureStripProps {
  nodes: readonly NodeItem[]
  background: Color
  size: number
  /** What the strip shows, for assistive technology. */
  label: string
  /** The name of each picture, shown when it is pointed at. */
  name: (node: NodeItem) => string
  className?: string
}

/**
 * A row of shape pictures on a strip of the diagram's own background, so they look the way they do on the stage.
 */
export function PictureStrip({ nodes, background, size, label, name, className }: PictureStripProps) {
  return (
    <div className={cx('insp-strip', className)} role="group" aria-label={label} style={{ background }}>
      {nodes.map((node) => (
        <Tooltip key={node.id} content={name(node)}>
          <span className="insp-strip__item">
            <ShapePicture node={node} background={background} size={size} />
          </span>
        </Tooltip>
      ))}
    </div>
  )
}
