import { mdText } from '../../document/markdown'
import type { Shape } from '../reading'

/** The way from one file of the starter to another, as a link's address: both are paths of the list, parted by "/". */
function wayTo(from: string, to: string): string {
  const here = from.split('/').slice(0, -1)
  const there = to.split('/')
  let shared = 0
  while (shared < here.length && shared < there.length - 1 && here[shared] === there[shared]) shared++
  return [...here.slice(shared).map(() => '..'), ...there.slice(shared)].join('/')
}

/** A link from the file `from` to a file of the starter, under a person's or the app's words. */
export function linkTo(from: string, to: string, words: string): string {
  return `[${mdText(words, 'cell')}](${wayTo(from, to)})`
}

/** A shape by its name, as a link to its home; by its name alone where it has no place, or stands on the page the words are written in. */
export function named(from: string, shape: Shape | string): string {
  if (typeof shape === 'string') return mdText(shape, 'cell')
  return shape.home === from ? mdText(shape.name, 'cell') : linkTo(from, shape.home, shape.name)
}
