import { wrapLines } from '../nodes/labelText'
import { NAME_AIR, nameBlock, namePlaces, titleBeginsAt, titleCorners, titleEndsAt } from './nameRules'
import type { NameAsk, NamePlace, Pt } from './nameRules'

/*
 * A zone that opens a diagram wears a mark in its north-east corner, and its title begins in its north-west
 * corner. A readable title that would reach the mark breaks again before it, as a title breaks at the east edge
 * of its zone.
 */

/**
 * How wide the block of a zone's title may be in its corner so that it ends the names' air before the mark of
 * its zone. No bound where the zone wears no mark, or where the block as it is asked keeps clear of the mark.
 */
export function roomBeforeMark(ask: NameAsk): number {
  const { mark, corners } = ask
  if (!mark || !corners || namePlaces(ask).some(({ place }) => place === 'corner')) return Number.POSITIVE_INFINITY
  // The corner's box begins on a whole pixel: up to half a pixel east of where its zone's corner is seen.
  return Math.floor(mark.box.x - NAME_AIR - titleBeginsAt(corners[0], ask.picture, titleCorners(corners, ask.arc)[0], ask.onTab) - 0.5)
}

/**
 * How wide a block that begins where the title of a zone begins in its corner may be so that it ends inside the
 * zone as it is seen: what the line under a title is cut for. `corners` as a title is asked by them, `picture`
 * how far the picture before the title reaches, `arc` the share of the north edge that a round corner takes,
 * `onTab` where the title of a zone on a tab begins (`NameAsk.onTab`).
 */
export function roomInZone(corners: readonly Pt[], picture = 0, arc = 0, onTab?: Pt): number {
  const [west, east] = titleCorners(corners, arc)
  // The corner's box begins on a whole pixel: up to half a pixel east of where its zone's corner is seen.
  return Math.floor(titleEndsAt(east) - titleBeginsAt(corners[0], picture, west, onTab) - 0.5)
}

/**
 * The lines of a title broken again so that their block is no wider than `room`: by the break of every label
 * (`wrapLines`), measured as the block is (`widthOf` at `size`, and the block's rim). Null where a word of the
 * title finds no room: a title is not cut inside a word.
 */
function linesBeforeMark(lines: readonly string[], room: number, size: number, widthOf: (line: string) => number): string[] | null {
  const most = room - nameBlock([0], size).width
  const words = lines.flatMap((line) => line.split(/\s+/))
  return words.every((word) => widthOf(word) <= most) ? wrapLines(lines.join('\n'), most, widthOf) : null
}

/**
 * The lines the title of a zone that wears a mark stands by: `own` as the document breaks them, `room` what
 * `roomBeforeMark` answers for their block, `drawn` the place it is drawn at now, coming, standing or going
 * (null: nothing of it is drawn). In its corner, and before it is drawn anywhere, its lines break again before
 * the mark. At another of its places, and where a word of it finds no room before the mark, they are the
 * document's. Null: it keeps the lines it has, because it is still drawn in its corner, where the document's
 * would reach the mark: it goes from its corner as it is.
 */
export function titleLines(own: readonly string[], room: number, drawn: NamePlace | null, size: number, widthOf: (line: string) => number): readonly string[] | null {
  if (!Number.isFinite(room) || (drawn !== null && drawn !== 'corner')) return own
  return linesBeforeMark(own, room, size, widthOf) ?? (drawn === null ? own : null)
}
