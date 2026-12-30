import { show } from '../api/fields'
import { markWritten } from '../model/formatMarks'

/**
 * Every sentence said about a shape of parts: each refusal names the part by its number and says the right form,
 * so that whoever wrote the parts (an agent, mostly) can put them right from the sentence alone.
 */

const PART_SAYS = {
  box: '"is", "at", "size", "turn" and "colour"',
  cylinder: '"is", "at", "size", "turn" and "colour"',
  cone: '"is", "at", "size", "turn" and "colour"',
  sphere: '"is", "at", "size", "turn" and "colour"',
  outline: '"is", "at", "path", "height", "turn" and "colour"',
  rod: '"is", "from", "to", "width" and "colour"',
} as const

type Kind = keyof typeof PART_SAYS

const SIZE_OF: Record<Exclude<Kind, 'outline' | 'rod'>, string> = {
  box: "a box's size is [width, height, depth]",
  cylinder: "a cylinder's size is [across, height]",
  cone: "a cone's size is [across, height]",
  sphere: "a sphere's size is [across] or [width, height, depth]",
}

const article = (kind: Kind): string => (kind === 'outline' ? 'an outline' : `a ${kind}`)
const thousands = (n: number): string => n.toLocaleString('en-US')

/** The mark of parts as it is written, between its quotation marks. */
export const PARTS_MARK = `"${markWritten('parts')}"`

/** How a shape of parts is written, for whoever is told to write one. */
export const PARTS_LIKE = `{ ${PARTS_MARK}: "shape/1", "parts": [ … ] }`

export const FORM = `Parts are ${PARTS_LIKE}.`
export const NOT_JSON = `The parts are not JSON that can be read. ${FORM}`
export const WRONG_MARK = `${PARTS_MARK} must be "shape/1".`
export const NO_PARTS = '"parts" is a list of at least one part.'
export const TOP_SIZE = '"size" is { "width": number, "depth": number, "height": number }.'

export const tooLong = (length: number, most: number): string =>
  `The parts are ${thousands(length)} characters as text; at most ${thousands(most)} are taken.`
export const tooMany = (count: number, most: number): string => `There are ${thousands(count)} parts; at most ${thousands(most)} are taken.`
export const nameTooLong = (most: number): string => `"name" is a text of at most ${most} characters.`
export const unknownTopKey = (key: string): string => `${show(key)} is not part of the parts form. It has ${PARTS_MARK}, "name", "size" and "parts".`
export const tooManyTriangles = (most: number): string => `These parts make more than ${thousands(most)} triangles. Use fewer or simpler parts.`

/** The way to a see-through figure, for whoever asks it of one part. */
const WHOLE_FIGURE_OPACITY = 'For the whole figure: "style": { "opacity": 0.4 } beside "parts".'

/** The sentences about one part, each beginning with its number as a person counts: `part 4: …`. */
export function partWords(number: number) {
  const say = (rest: string): string => `part ${number}: ${rest}`
  return {
    notAPart: () => say('a part is { "is": "box" | "cylinder" | "cone" | "sphere" | "rod" | "outline", … }.'),
    unknownKind: (given: string) => say(`"is" must be one of "box", "cylinder", "cone", "sphere", "rod" and "outline", not ${given}.`),
    unknownKey: (key: string, kind: Kind) => say(`${show(key)} is not part of ${article(kind)}. ${capital(article(kind))} has ${PART_SAYS[kind]}.${key === 'opacity' ? ` ${WHOLE_FIGURE_OPACITY}` : ''}`),
    at: (kind: Kind) => say(`"at" is [x, y, z], ${kind === 'outline' ? 'where the 0 0 of "path" stands, at the foot of the outline' : 'the middle of the part'}.`),
    size: (kind: keyof typeof SIZE_OF) => say(`${SIZE_OF[kind]}.`),
    tooSmall: (least: number) => say(`a size is at least ${least}.`),
    tooFar: (most: number) => say(`every number is within ${thousands(most)} either way.`),
    turn: () => say('"turn" is [degrees about x, degrees about y, degrees about z].'),
    colour: () => say('"colour" is "#rrggbb", as "#d01c1f".'),
    rod: () => say('a rod has "from" [x, y, z], "to" [x, y, z] and "width".'),
    rodEnds: () => say('the two ends of a rod, "from" and "to", are different points.'),
    outline: () => say('an outline has "path" (SVG path data seen from above) and "height" (how far it rises from "at").'),
    pathTooLong: (length: number, most: number) => say(`"path" is ${thousands(length)} characters; at most ${thousands(most)} are taken.`),
    pathLetters: () => say('"path" holds only the letters M L H V C S Q T A Z and numbers.'),
    pathOpen: () => say('every sub-path of "path" is closed: end each with Z.'),
    pathEmpty: () => say('"path" draws no closed outline.'),
    pathPoints: (most: number) => say(`"path" makes more than ${thousands(most)} points. Use a simpler outline.`),
  }
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** How many parts a figure has, as a person counts them: `6 parts`. */
export const countedParts = (parts: number): string => `${thousands(parts)} ${parts === 1 ? 'part' : 'parts'}`

const seenStanding = (how: string): string => `To see it standing: ${how}.`
const SEEN_BY_TOOL = seenStanding('screenshot_diagram in "3d"')

/** What was built, and how to look at it: one sentence among the notes of the operation that made it. */
export function builtWords(name: string, parts: number, triangles: number, solid: { width: number; height: number; depth: number }): string {
  const whole = (n: number): string => thousands(Math.round(n))
  const counted = `${countedParts(parts)}, ${thousands(triangles)} triangles`
  const measured = `${whole(solid.width)} wide, ${whole(solid.height)} tall and ${whole(solid.depth)} deep`
  return `"${name}": ${counted}, ${measured}. ${SEEN_BY_TOOL}`
}

/**
 * The notes of an operation as the command line prints them: how to look at what was built is the command
 * `picture`, as it is typed. The last place that says it is turned: a name of the drawing may stand before it.
 */
export function builtWordsTyped(note: string, picture: string): string {
  const at = note.lastIndexOf(SEEN_BY_TOOL)
  return at < 0 ? note : `${note.slice(0, at)}${seenStanding(picture)}${note.slice(at + SEEN_BY_TOOL.length)}`
}
