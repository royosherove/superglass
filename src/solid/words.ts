import { show } from '../api/fields'
import { markWritten } from '../model/formatMarks'

/**
 * Every sentence said about a shape of parts: each refusal names the part by its number and says the right form,
 * so that whoever wrote the parts (an agent, mostly) can put them right from the sentence alone.
 */

const PART_SAYS = {
  box: '"is", "at", "size", "turn", "colour", "opacity" and "bevel"',
  cylinder: '"is", "at", "size", "turn", "colour", "opacity" and "bevel"',
  cone: '"is", "at", "size", "turn", "colour" and "opacity"',
  sphere: '"is", "at", "size", "turn", "colour" and "opacity"',
  outline: '"is", "at", "path", "height", "turn", "colour", "opacity" and "bevel"',
  svg: '"is", "svg", "at", "size", "turn", "colour", "opacity" and "bevel"',
  rod: '"is", "from", "to", "width", "colour" and "opacity"',
} as const

type Kind = keyof typeof PART_SAYS

const SIZE_OF: Record<Exclude<Kind, 'outline' | 'rod'>, string> = {
  svg: "an svg's size is [width, height, how thick]",
  box: "a box's size is [width, height, depth]",
  cylinder: "a cylinder's size is [across, height]",
  cone: "a cone's size is [across, height]",
  sphere: "a sphere's size is [across] or [width, height, depth]",
}

const article = (kind: Kind): string => (kind === 'outline' || kind === 'svg' ? `an ${kind}` : `a ${kind}`)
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
/** `bevelled`: a part of the figure has a rounded edge, which takes the most triangles. */
export const tooManyTriangles = (most: number, bevelled = false): string =>
  `These parts make more than ${thousands(most)} triangles. ${bevelled ? 'Leave "bevel" out of some, or use' : 'Use'} fewer or simpler parts.`

/** The parts that take a rounded edge, for whoever asks it of another. */
const BEVELLED = 'A box, a cylinder, an outline and an svg take "bevel".'

/** Said where an outline is too thin for its bevel. */
const thinnedWords = (parts: number): string =>
  `The rounded edge of ${countedParts(parts)} is smaller than its "bevel", or left out: the outline is too thin for it.`

/** Said where the outlines of a figure cancel each other. */
export const NOTHING_STANDS = 'nothing of these parts can be seen: their outlines take each other away. Give each outline an area of its own.'

/** Said where the figures and the pictures of a batch have drawn what one batch may. */
export const BUILD_SPENT =
  'the figures and pictures of this batch take more work than one batch may. Send this shape and those after it in another batch, or give its outlines fewer points and holes.'

/** How a picture is sent as a part, for whoever has a logo or any other SVG. */
export const SVG_LIKE = '{ "is": "svg", "svg": "<svg …>" }'

/** The words by which a picture is asked for that is no part of its own. */
const MEANS_SVG = ['logo', 'picture', 'image']

const LIES_FLAT = 'or send it as "artSvg" in place of "parts": it then lies flat.'

/* What is said of a part that is a picture. Each stands behind the number of its part (`about`). */

export const SVG_SPENT = 'this batch reads more SVG than one batch may. Send the rest in another.'
export const SVG_GRADIENTS = 'a gradient stands in its middle colour.'
export const SVG_EDGE_ON = 'turned so, it is seen edge on in the flat view, which shows a figure from its front. A logo that lies flat in both views is "artSvg" in place of "parts".'
export const svgBevel = (most: number): string => `"bevel" is a number above 0 and at most half of how thick the SVG stands: here ${Math.floor(most * 1000) / 1000}.`
export const svgBevelLess = (bevel: number): string => `its edges are rounded by ${bevel}, half of what stands out of one colour, and no more.`
export const SVG_SIMPLIFIED = 'its finest detail was simplified, so that it fits a figure.'
export const SVG_STANDS_NOT = 'nothing in this SVG can stand in 3D: it needs a filled shape or a line with a width, and a photo inside an SVG does not count.'
export const svgOutlines = (count: number, most: number): string =>
  `this SVG makes ${thousands(count)} outlines, and a figure has at most ${thousands(most)} parts. Simplify it, ${LIES_FLAT}`
export const svgPoints = (count: number, most: number): string =>
  `this SVG draws ${thousands(count)} points, and at most ${thousands(most)} are read. Simplify it, ${LIES_FLAT}`
export const svgPathTooLong = (length: number, most: number): string =>
  `one outline of this SVG is ${thousands(length)} characters of path when simplified, and an outline has at most ${thousands(most)}. Simplify it, ${LIES_FLAT}`
export const svgPathsTooLong = (length: number, most: number): string =>
  `the outlines of this SVG are ${thousands(length)} characters of path when simplified, and at most ${thousands(most)} are taken. Simplify it, ${LIES_FLAT}`
export const svgLinesLeftOut = (count: number): string =>
  `${count === 1 ? '1 stroke was' : `${thousands(count)} strokes were`} left out: a figure has no room for so many lines, or for one that crosses itself so often. To keep a stroke, turn it into an outline in a drawing tool.`
export const svgCrossed = (count: number): string =>
  `${count === 1 ? '1 outline crosses itself' : `${thousands(count)} outlines cross themselves`}, so a part of it may be missing or filled. Unite the shape in a drawing tool.`

/** The sentences about one part, each beginning with its number as a person counts: `part 4: …`. */
export function partWords(number: number) {
  const say = (rest: string): string => `part ${number}: ${rest}`
  return {
    notAPart: () => say('a part is { "is": "box" | "cylinder" | "cone" | "sphere" | "rod" | "outline", … }.'),
    /** `svgTaken`: a picture may be sent in the place of a part. */
    unknownKind: (given: unknown, svgTaken: boolean) => {
      const kinds = svgTaken ? '"rod", "outline" and "svg"' : '"rod" and "outline"'
      const logo = svgTaken && MEANS_SVG.includes(given as string) ? ` For a logo or any SVG: ${SVG_LIKE}.` : ''
      return say(`"is" must be one of "box", "cylinder", "cone", "sphere", ${kinds}, not ${show(given)}.${logo}`)
    },
    /** Something said of the part as a whole. */
    about: (sentence: string) => say(sentence),
    svg: (most: number) => say(`"svg" is the text of an SVG, at most ${thousands(most)} characters.`),
    unknownKey: (key: string, kind: Kind) => say(`${show(key)} is not part of ${article(kind)}. ${capital(article(kind))} has ${PART_SAYS[kind]}.${key === 'bevel' ? ` ${BEVELLED}` : ''}`),
    at: (kind: Kind) => say(`"at" is [x, y, z], ${kind === 'outline' ? 'where the 0 0 of "path" stands, at the foot of the outline' : kind === 'svg' ? 'the middle of what the SVG draws' : 'the middle of the part'}.`),
    size: (kind: keyof typeof SIZE_OF) => say(`${SIZE_OF[kind]}.`),
    tooSmall: (least: number) => say(`a size is at least ${least}.`),
    tooFar: (most: number) => say(`every number is within ${thousands(most)} either way.`),
    turn: () => say('"turn" is [degrees about x, degrees about y, degrees about z].'),
    colour: () => say('"colour" is "#rrggbb", as "#d01c1f".'),
    opacity: () => say('"opacity" is a number above 0 and at most 1, as 0.4.'),
    bevel: (most: number) => say(`"bevel" is a number above 0 and at most half of the part's least side: here ${Math.floor(most * 1000) / 1000}.`),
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

/** How many parts of a figure came out of a picture, and in how many colours. */
export interface OutOfSvg {
  parts: number
  colours: number
}

const outOfSvg = (svg: OutOfSvg, parts: number): string =>
  `${svg.parts < parts ? `, ${thousands(svg.parts)} of them` : ''} out of an SVG in ${thousands(svg.colours)} ${svg.colours === 1 ? 'colour' : 'colours'}`

const seenStanding = (how: string): string => `To see it standing: ${how}.`
const SEEN_BY_TOOL = seenStanding('screenshot_diagram in "3d"')

/** What was built, and how to look at it: one sentence among the notes of the operation that made it. */
export function builtWords(name: string, parts: number, triangles: number, solid: { width: number; height: number; depth: number; thinned?: number }, svg?: OutOfSvg): string {
  const whole = (n: number): string => thousands(Math.round(n))
  const counted = `${countedParts(parts)}${svg ? outOfSvg(svg, parts) : ''}, ${thousands(triangles)} triangles`
  const measured = `${whole(solid.width)} wide, ${whole(solid.height)} tall and ${whole(solid.depth)} deep`
  const thinned = solid.thinned ? ` ${thinnedWords(solid.thinned)}` : ''
  return `"${name}": ${counted}, ${measured}.${thinned} ${SEEN_BY_TOOL}`
}

/**
 * The notes of an operation as the command line prints them: how to look at what was built is the command
 * `picture`, as it is typed. The last place that says it is turned: a name of the drawing may stand before it.
 */
export function builtWordsTyped(note: string, picture: string): string {
  const at = note.lastIndexOf(SEEN_BY_TOOL)
  return at < 0 ? note : `${note.slice(0, at)}${seenStanding(picture)}${note.slice(at + SEEN_BY_TOOL.length)}`
}
