import type { KeyboardEvent } from 'react'

/** The tile to go to from `from` for a key, or undefined where the key moves nothing. */
function tileFor(tiles: HTMLElement[], from: HTMLElement, key: string): HTMLElement | undefined {
  const index = tiles.indexOf(from)
  if (key === 'ArrowRight') return tiles[index + 1]
  if (key === 'ArrowLeft') return tiles[index - 1]
  if (key === 'Home') return tiles[0]
  if (key === 'End') return tiles[tiles.length - 1]
  if (key !== 'ArrowDown' && key !== 'ArrowUp') return undefined
  // Up and down go by where the tiles stand, since how many stand in a row follows the dialog's width.
  const here = from.getBoundingClientRect()
  const way = key === 'ArrowDown' ? 1 : -1
  return tiles
    .map((tile) => ({ tile, box: tile.getBoundingClientRect() }))
    .filter(({ box }) => (box.top - here.top) * way >= 1)
    .sort((a, b) => (a.box.top - b.box.top) * way || Math.abs(a.box.left - here.left) - Math.abs(b.box.left - here.left))[0]?.tile
}

/**
 * The arrow keys walk the tiles of "My shapes": left and right through all of them in their order, up and down to
 * the nearest tile of the row above or below, Home and End to the first and the last. For a key pressed on a tile.
 */
export function walkTiles(event: KeyboardEvent<HTMLElement>): void {
  const from = event.target
  if (!(from instanceof HTMLElement) || !from.classList.contains('my-shapes__add')) return
  const tiles = [...(from.closest('.my-shapes')?.querySelectorAll<HTMLElement>('.my-shapes__add') ?? [])]
  const to = tileFor(tiles, from, event.key)
  if (!to) return
  event.preventDefault()
  to.focus()
}
