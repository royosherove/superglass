import type { UnwrapPlan } from './unwrap'

/**
 * The sentences of an Unwrap that the answer of the operation and the message of the app both say. Each is empty
 * where there is nothing to say. The names are handed in as they are to be read: an answer writes a shape in
 * quotation marks or with its id, a message writes its words alone.
 */

/** So many of a thing, the number written plain. */
const some = (count: number, one: string, several: string): string => `${count} ${count === 1 ? one : several}`

/**
 * Where the connectors that said no shape inside end and start now.
 * @param entry the shape at which those that arrive end
 * @param exit the shapes at which those that leave start, as a sentence lists them
 */
export function unsaidEndsSentence({ arriving, leaving }: UnwrapPlan['unsaid'], entry: string, exit: string): string {
  const count = arriving + leaving
  if (count === 0) return ''
  const ends = arriving > 0 ? [`${count === 1 ? 'ends' : 'end'} at ${entry}`] : []
  const starts = leaving > 0 ? [`${count === 1 ? 'starts' : 'start'} at ${exit}`] : []
  return `${some(count, 'connector', 'connectors')} that said no shape inside now ${[...ends, ...starts].join(' and ')}.`
}

/** The shapes that stand on the layer of the shape that was unwrapped, since the diagram has no room for a layer of their own. */
export function crowdedSentence(shapes: number, layer: string): string {
  return shapes === 0 ? '' : `A diagram holds no more layers, so ${some(shapes, 'shape stands', 'shapes stand')} on ${layer}.`
}

/** The stories that have more steps that cannot happen than they had. A change of the drawing other than an Unwrap says it in the same words. */
export function storiesCannotSentence(stories: number): string {
  return stories === 0 ? '' : `${some(stories, 'story has', 'stories have')} steps that cannot happen now.`
}
