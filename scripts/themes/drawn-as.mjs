// The pictures that the rules of a generated icon set do not make: a shape that is drawn as the picture of
// another shape with one part in its own colour, so that the two belong together and are told apart. The
// generated sets (notation.mjs, schematic.mjs, slate.mjs) read this file, and each says which part of its
// pictures turns. One more shape joins by one row.

/** A shape by its id, and the shape whose picture it is drawn as. */
export const DRAWN_AS = { 'claude-platform': 'claude-code' }

const shape = (defaults, id) => defaults.CONCEPTS.find((concept) => concept.id === id)

/** The ids of what every built-in folder holds and the rules of a set draw: a shape of the table is not among them. */
export const drawnByRules = (check) => new Set(check.builtInFolderConcepts().map((concept) => concept.id).filter((id) => !(id in DRAWN_AS)))

/**
 * The picture of each shape of the table, as [id, text]: the text that the set `made` for the other shape, with
 * `part(other)`, the words of that text that hold the part and its colour, in the own colour of the shape (the
 * `style.fill` of its file, read from the catalogue). A row that cannot be drawn is a sentence in `problems`.
 */
export function copies({ defaults, parse, made, part, problems }) {
  const pictures = []
  for (const [id, other] of Object.entries(DRAWN_AS)) {
    const own = shape(defaults, id)?.style?.fill
    const text = made(other)
    if (!own || !text) {
      problems.push(own ? `${id}: it is drawn as ${other}, which this set has not drawn` : `${id}: it is no shape of the catalogue with a colour of its own`)
      continue
    }
    const words = part(other)
    const copy = text.replaceAll(words, words.replace(/#[0-9a-f]{6}/, own))
    const read = parse.parseArtwork(copy)
    if (copy === text) problems.push(`${id}: the picture of ${other} has no part ${words} to draw in ${own}`)
    else if (!read.artwork || read.problems.length) problems.push(`${id}: not sound artwork: ${read.problems.join(' ')}`)
    else pictures.push([id, copy])
  }
  return pictures
}

/** What the page of a set says of these pictures, in one sentence; `part` is the set's own word for the part that turns. */
export function drawnAsWords(defaults, part) {
  const rows = Object.entries(DRAWN_AS).map(([id, other]) => `${shape(defaults, id).name} is the picture of ${shape(defaults, other).name} with ${part} in the colour of its own shape`)
  return `${rows.length === 1 ? 'One picture is' : `${rows.length} pictures are`} not made by these rules: ${rows.join('; ')}.`
}
