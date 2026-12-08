import { useRef, useState } from 'react'
import type { ButtonHTMLAttributes, KeyboardEvent, MouseEvent, ReactNode, Ref } from 'react'
import { cx } from './cx'
import { control } from './focus'
import { gridMove } from './gridMove'
import { useMergedRef } from './refs'
import { Tooltip } from './Tooltip'
import { createTypeahead, isTypingKey, typeaheadMatch } from './typeahead'

export interface Tile {
  /** Stable key, handed back by `onSelect`. */
  id: string
  /** The name under the picture; also what typing jumps to. */
  label: string
  /** The picture: an inline SVG, an `<img>`, an icon. It is fitted into the tile's picture box. */
  picture: ReactNode
  /** Extra words for the tooltip and for screen readers ("Runs on a schedule"). */
  description?: string
  disabled?: boolean
}

/** What `tileProps` may return: any `<button>` attribute, `data-` attributes included. */
export type TileButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  [data: `data-${string}`]: string | number | boolean | undefined
}

export interface TileGridProps {
  tiles: Tile[]
  /** Tiles per row. Default 3. */
  columns?: number
  /** The tile shown as current (the armed shape, the chosen theme). */
  value?: string | null
  /** A click, Enter or Space on a tile. The event tells you about Shift and the other modifiers. */
  onSelect: (id: string, event: MouseEvent<HTMLButtonElement>) => void
  /** Extra attributes for each tile's `<button>`: pointer handlers for dragging a tile out, `draggable`, `data-…`. */
  tileProps?: (tile: Tile) => TileButtonProps
  /** Picture box 32px (`sm`) or 44px (`md`, the default). */
  size?: 'sm' | 'md'
  className?: string
  'aria-label'?: string
  /** The grid element; the tiles are its `button`s. */
  ref?: Ref<HTMLDivElement>
}

const MOVES = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']

/**
 * A grid of picture tiles with their names: a shape family, a set of themes. One Tab stop; the arrow keys walk
 * the grid in both directions, Home / End go to the ends of the row (with Ctrl or ⌘: of the grid), typing jumps
 * to a name, Enter or Space chooses.
 */
export function TileGrid({
  tiles,
  columns = 3,
  value,
  onSelect,
  tileProps,
  size = 'md',
  className,
  'aria-label': ariaLabel,
  ref,
}: TileGridProps) {
  const root = useRef<HTMLDivElement>(null)
  const rootRef = useMergedRef(root, ref)
  const [typeahead] = useState(createTypeahead)
  /** The tile that is in the Tab order: the one focused last; the current one (or the first) until then. */
  const [stop, setStop] = useState<string | null>(null)
  const cols = Math.max(1, Math.floor(columns))
  const enabled = tiles.map((t) => !t.disabled)
  const firstUsable = enabled.indexOf(true)
  const preferred = [stop, value].map((id) => tiles.findIndex((t) => t.id === id && !t.disabled)).find((i) => i >= 0)
  const tabStop = preferred ?? firstUsable

  const focusTile = (index: number) => {
    root.current?.querySelectorAll<HTMLElement>('.k-tile')[index]?.focus()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.altKey) return
    let to = -1
    if (isTypingKey(e)) {
      const labels = tiles.map((t) => (t.disabled ? null : t.label))
      to = typeaheadMatch(labels, typeahead.push(e.key), index)
      // A letter with no match is still not for the stage's single-key tools while the grid has the keyboard.
      e.preventDefault()
      e.stopPropagation()
    } else {
      typeahead.reset()
      if (!MOVES.includes(e.key)) return
      // At an edge too: an arrow that has nowhere to go must not nudge a shape on the stage instead.
      e.preventDefault()
      e.stopPropagation()
      to = gridMove(e.key, index, enabled, cols, e.ctrlKey || e.metaKey)
    }
    if (to >= 0 && to !== index) focusTile(to)
  }

  const rows: Tile[][] = []
  for (let i = 0; i < tiles.length; i += cols) rows.push(tiles.slice(i, i + cols))

  return (
    <div
      ref={rootRef}
      role="grid"
      className={cx('k-tiles', size === 'sm' && 'k-tiles--sm', className)}
      aria-label={ariaLabel}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {rows.map((row, r) => (
        <div key={row[0].id} role="row" className="k-tiles__row">
          {row.map((tile, c) => {
            const index = r * cols + c
            const extra = tileProps?.(tile)
            const button = (
              <button
                type="button"
                aria-description={tile.description}
                {...extra}
                className={cx('k-tile', tile.id === value && 'is-current', extra?.className)}
                aria-current={tile.id === value ? 'true' : undefined}
                tabIndex={index === tabStop ? 0 : -1}
                disabled={tile.disabled}
                {...control}
                onFocus={(e) => {
                  setStop(tile.id)
                  extra?.onFocus?.(e)
                }}
                onClick={(e) => {
                  extra?.onClick?.(e)
                  if (!e.defaultPrevented) onSelect(tile.id, e)
                }}
                onKeyDown={(e) => {
                  extra?.onKeyDown?.(e)
                  if (!e.defaultPrevented) onKeyDown(e, index)
                }}
              >
                <span className="k-tile__picture" aria-hidden="true">
                  {tile.picture}
                </span>
                <span className="k-tile__label">{tile.label}</span>
              </button>
            )
            return (
              <div key={tile.id} role="gridcell" className="k-tiles__cell">
                {tile.description ? <Tooltip content={tile.description}>{button}</Tooltip> : button}
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}
