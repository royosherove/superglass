import fs from 'node:fs'
import { TOLERANCE, ofTheDrawing, sentElsewhere } from '../../src/stageRoom/tries/judge.ts'
import type { Box, Room } from '../../src/stageRoom/tries/room.ts'

/*
 * MAIN'S PLACES: every box of a row at rest as THE BASE'S BUILD has it (main-places.json, written by
 * `SUPERGLASS_ROOM_MAIN=write` with the table pointed at that build). A build under test stands where main stands,
 * to half a px, in every row that is no known row: the proof that the one authority changed nothing on main
 * where main had no fault.
 */

const FILE = new URL('./main-places.json', import.meta.url)

/**
 * A row's boxes by what they are of (a thing's id, or `shape "<its name>"`) and their turn among their like, FROM
 * THE LEFT, THEN FROM THE TOP: never the scene's own order, which one build changes from load to load. Each box
 * is x, y, width, height to a tenth of a px.
 */
type Boxes = Record<string, number[]>
type Like = Map<string, number[][]>

const tenth = ({ x, y, width, height }: Box): number[] => [x, y, width, height].map((n) => Math.round(n * 10) / 10)
const fromTheLeft = (a: number[], b: number[]): number => a.map((n, i) => n - b[i]).find((n) => n !== 0) ?? 0
const apart = (a: number[], b: number[]): number => Math.max(...a.map((n, i) => Math.abs(n - b[i])))

function gathered(boxes: Iterable<readonly [string, number[]]>): Like {
  const like: Like = new Map()
  for (const [what, box] of boxes) like.set(what, [...(like.get(what) ?? []), box])
  return like
}

/** The boxes of a room, like with like. What comes and goes by itself is left out, by that word of its row. */
const likeOf = (room: Room): Like =>
  gathered([...room.things.filter((thing) => thing.moves !== 'comesAndGoes').map((thing) => [thing.id, tenth(thing.box)] as const), ...room.shapes.map((shape) => [`shape "${shape.name}"`, tenth(shape.box)] as const)])

const kept = (): Record<string, Boxes> => (fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {})

/** Keeps a row's boxes as main's. */
export function keepAsMains(row: string, room: Room): void {
  const boxes: Boxes = Object.fromEntries([...likeOf(room)].flatMap(([what, like]) => like.sort(fromTheLeft).map((box, nth) => [`${what}#${nth}`, box] as const)))
  const all = { ...kept(), [row]: boxes }
  fs.writeFileSync(FILE, `${JSON.stringify(Object.fromEntries(Object.entries(all).sort(([a], [b]) => a.localeCompare(b))), null, 1)}\n`)
}

/**
 * Where a row's boxes are not main's: one sentence each (`apart`); null where main's file has no such row. Each
 * of main's boxes is held against the nearest of its like here, so that the order two like things are read in
 * decides nothing. A thing the room SENT elsewhere, made smaller or hid is not held: main had it on what it must
 * never lie on, so its place is another by design; what is said of it is answered apart (`sent`), for the note.
 * A thing of the page is so forgiven by its id; a keyed thing the drawing draws (a link's plate) BY ITS BOX, never
 * by its id: the plates the room left at their homes are held to main's like every other box.
 * THE DRAWING'S OWN WORDS (the names of shapes, the icons on a line) are held only where `words` asks: after
 * several shapes pressed in turn main's own build lays them in one of two ways from run to run (two writes of
 * main differed in them by up to 64 px, the bars and the shapes to the px), so there they are counted, not held.
 */
export function apartFromMains(row: string, room: Room, words: boolean): { apart: string[]; sent: string[]; wordsApart: number } | null {
  const mains = kept()[row]
  if (!mains) return null
  const here = likeOf(room)
  const elsewhere = room.said.filter((one) => sentElsewhere(one) || one.gave === 'hide')
  const byDesign = new Set(elsewhere.filter((one) => one.key === undefined).map((one) => one.id))
  const sentBoxes = elsewhere.flatMap((one) => (one.key !== undefined && one.at ? [tenth(one.at)] : []))
  const ofWords = new Set(room.things.filter(ofTheDrawing).map((thing) => thing.id))
  const apartHere: string[] = []
  const sent: string[] = []
  let wordsApart = 0
  /** `is`: the box the sentence is about, where it is one of this room's. */
  const say = (what: string, sentence: string, is?: number[]): void => {
    if (!words && ofWords.has(what)) wordsApart += 1
    else (byDesign.has(what) || (is && sentBoxes.some((box) => apart(box, is) === 0)) ? sent : apartHere).push(sentence)
  }
  for (const [what, boxes] of gathered(Object.entries(mains).map(([key, box]) => [key.replace(/#\d+$/, ''), box] as const))) {
    const left = [...(here.get(what) ?? [])]
    here.delete(what)
    for (const was of boxes) {
      if (left.length === 0) {
        say(what, `${what} stands on main (${was.join(', ')}) and not here`)
        continue
      }
      const is = left.reduce((best, box) => (apart(box, was) < apart(best, was) ? box : best))
      left.splice(left.indexOf(is), 1)
      if (apart(is, was) > TOLERANCE) say(what, `${what} stands at ${is.join(', ')} and on main at ${was.join(', ')}: ${Math.round(apart(is, was) * 10) / 10} px apart`, is)
    }
    here.set(what, left)
  }
  for (const [what, boxes] of here) for (const is of boxes) say(what, `${what} stands here (${is.join(', ')}) and not on main`, is)
  return { apart: apartHere, sent, wordsApart }
}
