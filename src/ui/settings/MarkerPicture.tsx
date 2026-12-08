import type { Marker } from '../../hereMarker/choice'
import { SIZE_PX } from '../../hereMarker/outline'
import { pictureOf } from '../../hereMarker/picture'
import type { Point } from '../../hereMarker/place'
import type { Color } from '../../model/types'

/** The room round the marker on its tile. */
const AIR = 3

const closed = (line: readonly Point[]): string => `M${line.map(({ x, y }) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`

/**
 * A small picture of a marker as it stands on the drawing in hand: its form and colour with both rims, on a
 * tile of that drawing's canvas colour, so that a person judges a choice against what it will stand on. The
 * same numbers as the stage paints (src/hereMarker/picture.ts), drawn `high` pixels high.
 */
export function MarkerPicture({ look, canvas, high }: { look: Pick<Marker, 'shape' | 'colour' | 'size'>; canvas: Color; high: number }) {
  const size = SIZE_PX[look.size]
  const wide = size.width + 2 * AIR
  const tall = size.height + 2 * AIR
  return (
    <svg className="settings__marker" width={(high * wide) / tall} height={high} viewBox={`${-AIR} ${-AIR} ${wide} ${tall}`} aria-hidden="true">
      <rect x={-AIR} y={-AIR} width={wide} height={tall} rx={4} fill={canvas} />
      {pictureOf(look, size, canvas, 'down').map((layer, index) => (
        <path
          key={index}
          d={layer.lines.map(closed).join('')}
          fill={layer.fill ?? 'none'}
          fillRule="evenodd"
          stroke={layer.stroke?.colour ?? 'none'}
          strokeWidth={layer.stroke?.width}
          strokeLinejoin="round"
        />
      ))}
    </svg>
  )
}
