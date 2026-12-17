import { useLayoutEffect, useRef } from 'react'
import { sizesOf, USUAL } from '../settings/textSizeChoice'
import { useTextSize } from '../settings/textSizeChoices'
import { tileLetter } from './tileLetter'

/** The letters that suit each name on one line of a tile, kept while that line stays as it is. */
interface Fitted {
  /** The line: its room in px, the letters of the interface and their font. */
  line: string
  letters: Map<string, number>
}

/** A px the room is counted short by: the tile's width is read in whole px. */
const MARGIN = 1

const LEAST = sizesOf(USUAL.step).sm

let pen: CanvasRenderingContext2D | null | undefined

/**
 * Says the letters of a name in px on the tiles of which `first` is one name, or nothing where the tiles have no
 * width yet or nothing can measure a word.
 */
function fitterOf(first: HTMLElement | undefined, letter: number, kept: Fitted): ((name: string) => number) | null {
  const tile = first?.parentElement
  if (!first || !tile) return null
  const box = getComputedStyle(tile)
  const room = tile.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight) - MARGIN
  if (room <= 0) return null
  pen ??= document.createElement('canvas').getContext('2d')
  const drawn = pen
  if (!drawn) return null
  const { fontWeight, fontFamily } = getComputedStyle(first)
  const line = `${room} ${letter} ${fontWeight} ${fontFamily}`
  if (kept.line !== line) {
    kept.line = line
    kept.letters = new Map()
  }
  const widthOf = (text: string, size: number): number => {
    drawn.font = `${fontWeight} ${size}px ${fontFamily}`
    return drawn.measureText(text).width
  }
  return (name) => {
    const known = kept.letters.get(name)
    if (known !== undefined) return known
    const fitted = tileLetter(name, room, letter, LEAST, widthOf)
    kept.letters.set(name, fitted)
    return fitted
  }
}

/**
 * For a list of picks: where it is a grid of tiles, a name with a word wider than its tile wears smaller letters
 * (see `tileLetter`); every other name, and every name of a list of lines, wears what its sheet gives it.
 */
export function useTileLetters(listId: string, grid: boolean): void {
  const letter = sizesOf(useTextSize().step).sm
  const fitted = useRef<Fitted>({ line: '', letters: new Map() })

  // After every drawing: the list may hold other names, and its tiles are as wide as the window lets them be.
  useLayoutEffect(() => {
    const names = [...(document.getElementById(listId)?.querySelectorAll<HTMLElement>('.pick__name') ?? [])]
    const fit = grid && letter > LEAST ? fitterOf(names[0], letter, fitted.current) : null
    for (const name of names) {
      const size = fit?.(name.textContent) ?? letter
      const wanted = size < letter ? `${size}px` : ''
      if (name.style.fontSize !== wanted) name.style.fontSize = wanted
    }
  })
}
