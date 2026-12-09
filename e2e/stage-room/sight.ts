import fs from 'node:fs'
import type { Room } from '../../src/stageRoom/tries/room.ts'

/*
 * WHAT IS IN SIGHT IN A ROW: the ids of the things the one reader read at rest in each fault row ON THE TREE'S
 * APP (in-sight.json, written by `SUPERGLASS_ROOM_SIGHT=write` with the table pointed at it: what is read is added to
 * what stands). A case's title names them, so that `-g <id>` runs every row in which the thing is in sight and
 * not only the rows whose cell brings it up; a row that shows a thing its title does not name fails until the
 * file is written again. A pure case cannot see what is in sight: so the list is kept from a run.
 */

const FILE = new URL('./in-sight.json', import.meta.url)
const KEPT: Record<string, string[]> = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {}

/** The things of the lists in sight in a room, by their ids. */
const idsIn = (room: Room, among = room.things): string[] => [...new Set(among.map((thing) => thing.id).filter((id) => !id.startsWith('unlisted:')))].sort()

/** The things read in sight in the row on the tree's app. */
export const inSightIn = (row: string): string[] => KEPT[row] ?? []

export function keepInSight(row: string, room: Room): void {
  const all: Record<string, string[]> = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {}
  all[row] = [...new Set([...(all[row] ?? []), ...idsIn(room)])].sort()
  fs.writeFileSync(FILE, `${JSON.stringify(Object.fromEntries(Object.entries(all).sort(([a], [b]) => a.localeCompare(b))), null, 1)}\n`)
}

/** What is in sight and not among the named. What comes and goes by its row's word (a message) is named where it was seen and asked of no run. */
export const inSightUnnamed = (room: Room, named: readonly string[]): string[] => idsIn(room, room.things.filter((thing) => thing.moves !== 'comesAndGoes')).filter((id) => !named.includes(id))
