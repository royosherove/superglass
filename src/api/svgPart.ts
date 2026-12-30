/**
 * A PICTURE IN THE PLACE OF A PART: what an operation sends as `{ "is": "svg", "svg": "<svg …>" }` for a figure. The
 * text is read by the one judge of a sent picture (./sentArtwork.ts) on the budget of its batch, stood up as outlines
 * (../solid/fromArtwork.ts), and is then gone: a drawing keeps the outlines, in the form it has always had.
 *
 * It stands beside ./sentParts.ts and not in it, so that a page that takes a dropped file of parts does not carry the
 * reader of SVG.
 */
import { parseArtwork } from '../art/parse'
import type { SvgWork } from '../art/readSvg'
import { standUp } from '../solid/fromArtwork'
import type { Stance } from '../solid/fromArtwork'
import { keptOpacity, PARTS_LIMITS } from '../solid/parts'
import type { SvgDoor, Triple } from '../solid/parts'
import { partWords } from '../solid/words'
import type { OutOfSvg } from '../solid/words'
import { brandPicture } from './brandPicture'
import type { BrandWorn } from './brandPicture'
import { ARTWORK_MAX, judgeSentArtwork } from './sentArtwork'

const KEYS = ['is', 'svg', 'at', 'size', 'turn', 'colour', 'opacity', 'bevel']
/** The least side of a standing picture: half of its thickness may go into the steps between its colours. */
const LEAST_SIDE = 1
const HEX = /^#[0-9a-f]{6}$/i

/** The door for the pictures among the parts of one operation, and what came of them. */
export interface SvgParts extends SvgDoor {
  /** What was left out of them or changed, each with the number of its part. */
  readonly said: string[]
  /** How many outlines came out of them and in how many colours; undefined where no picture stood up. */
  came(): OutOfSvg | undefined
}

/** `work` is what is left of the steps of the batch; `own` is the picture that the shape has, for a part that sends none;
 * `worn` is where a picture is found that is asked of the brand of the drawing ("brand:logo"). */
export function svgParts(work: SvgWork, own?: string, worn: () => BrandWorn = () => ({})): SvgParts {
  const said: string[] = []
  const colours = new Set<string>()
  let parts = 0
  return {
    said,
    text: PARTS_LIMITS.text + ARTWORK_MAX,
    work,
    came: () => (parts > 0 ? { parts, colours: colours.size } : undefined),
    outlines(part, number) {
      const say = partWords(number)
      const { stance, problems } = stanceOf(part, number)
      const sent = part.svg ?? own
      if (typeof sent !== 'string' || sent.trim() === '' || sent.length > ARTWORK_MAX) problems.push(say.svg(ARTWORK_MAX))
      if (problems.length > 0 || typeof sent !== 'string') return { problems }
      const ofBrand = brandPicture(sent, worn)
      if (ofBrand && 'refusal' in ofBrand) return { problems: [say.about(ofBrand.refusal)] }
      const judged = judgeSentArtwork(ofBrand?.svg ?? sent, work, { is: say.about('this SVG'), of: say.about('') })
      if ('refusal' in judged) return { problems: [judged.refusal] }
      const { artwork } = parseArtwork(judged.artSvg)
      const stood = artwork && standUp(artwork, stance, work)
      if (!stood?.ok) return { problems: [say.about(stood ? stood.problem : 'nothing in this SVG can be drawn.')] }
      parts += stood.parts.length
      for (const colour of stood.colours) colours.add(colour)
      said.push(...judged.warnings, ...stood.said.map(say.about))
      return stood.parts
    },
  }
}

/** How a sent picture is to stand, and every sentence about what is wrong with what it says of that. */
function stanceOf(part: Readonly<Record<string, unknown>>, number: number): { stance: Stance; problems: string[] } {
  const say = partWords(number)
  const problems = Object.keys(part)
    .filter((key) => !KEYS.includes(key))
    .map((key) => say.unknownKey(key, 'svg'))
  const three = (value: unknown, wrong: string): Triple | undefined => {
    if (value === undefined) return undefined
    if (Array.isArray(value) && value.length === 3 && value.every((n) => typeof n === 'number' && Number.isFinite(n))) {
      if (value.some((n) => Math.abs(n) > PARTS_LIMITS.extent)) problems.push(say.tooFar(PARTS_LIMITS.extent))
      return value as Triple
    }
    problems.push(wrong)
    return undefined
  }
  const stance: Stance = {
    size: three(part.size, say.size('svg')),
    at: three(part.at, say.at('svg')),
    turn: three(part.turn, say.turn()),
  }
  if (stance.size?.some((side) => side < LEAST_SIDE)) problems.push(say.tooSmall(LEAST_SIDE))
  if (typeof part.colour === 'string' && HEX.test(part.colour)) stance.colour = part.colour.toLowerCase()
  else if (part.colour !== undefined) problems.push(say.colour())
  const opacity = keptOpacity(part.opacity)
  if (opacity !== null) stance.opacity = opacity
  else if (part.opacity !== undefined) problems.push(say.opacity())
  // The reader of the picture knows how thick it stands, and so how far its edges may be rounded.
  if (typeof part.bevel === 'number' && part.bevel > 0 && Number.isFinite(part.bevel)) stance.bevel = part.bevel
  else if (part.bevel !== undefined) problems.push(say.about('"bevel" is a number above 0, as 2.'))
  return { stance, problems }
}
