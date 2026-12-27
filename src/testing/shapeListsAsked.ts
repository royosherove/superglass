import { fold } from '../commands/fuzzy'
import { listOpened } from '../commands/palette/openedFor'
import { whatRowIs } from '../commands/palette/order'
import { leadsTo } from '../commands/palette/packLeads'
import { enter, offered } from '../commands/palette/tableStates'
import type { Command } from '../commands/registry'
import { CAME_LATER } from '../model/arrivals'
import { cloudMakers } from '../model/cloudMakers'
import { AWS_CONCEPTS, CONCEPTS, SHIPPED_PACKS } from '../model/defaults'
import { chooseShell } from '../store/shellChoice'
import { cameAfterEveryPack, ofAPackAfter } from './cameAfterAPack'
import type { Draft } from './shapeDrafts'
import { listsLines, typingsOfTwoWords } from './shapeLists'
import type { List, ListsAsked, Pair, Row } from './shapeLists'
import { aPairCanBeLaid, withThePairLaid } from './shapeListsPairs'
import { typingsFor, typingsShared } from './shapeMoves'

/**
 * The askings of the real lists of commands for a draft that the model holds: a test stands in for the export,
 * the persistence and the interaction of the stage and registers every command before it asks (as the walks of
 * ../commands/palette/makerPacksWalks.ts do). A typing is asked of the whole list as it is, in the interface
 * chosen and the state entered, and of the same list without the one command of the draft. Where the test
 * stands in for the table of pairs (./shapeListsPairs), a pair is laid behind the pairs of the app for an asking.
 */

/** What the id of the command that adds a shape begins with. */
const ADDS = 'insert.concept.'

const rowOf = (command: Command): Row => ({ id: command.id, title: command.title, ...(command.id.startsWith(ADDS) ? { shape: command.id.slice(ADDS.length) } : {}) })

/** The folder of the cloud pack that came last, as the order of arrival names it. */
function lastCloudPack(): string | undefined {
  const folders = new Set(cloudMakers().map((pack) => pack.id))
  return CAME_LATER.findLast((folder) => folders.has(folder))
}

/**
 * The askings for one draft; nothing where the reader took no shape of its file, so that it stands in no list.
 * `beside` names the drafts that lie beside it: their commands are left out of both lists, and their names are
 * none of the names that the draft may answer.
 */
export function askingsOf(draft: Draft, beside: readonly string[] = []): ListsAsked | undefined {
  const shape = SHIPPED_PACKS.find((pack) => pack.id === draft.pack)?.shapes.find((one) => one.id === draft.id)
  const command = offered().find((one) => one.id === `${ADDS}${draft.id}`)
  if (shape === undefined || command === undefined) return undefined
  const others = new Set(beside)
  const clouds = new Set(cloudMakers().flatMap((pack) => pack.shapes.map((one) => one.id)))
  const last = lastCloudPack()
  const afterTheClouds = last === undefined ? () => false : ofAPackAfter(last)
  let entered: { list: List; now: Command[]; before: Command[] } | undefined
  /** The list with the draft and the list without it, in the interface and the state of `list`: entered once for the typings that follow one another. */
  const listsOf = (list: List): { now: Command[]; before: Command[] } => {
    if (entered?.list !== list) {
      chooseShell(list.shell)
      enter(list.state)
      const now = offered().filter((one) => !one.id.startsWith(ADDS) || !others.has(one.id.slice(ADDS.length)))
      entered = { list, now, before: now.filter((one) => one.id !== command.id) }
    }
    return entered
  }
  const typings = typingsFor(shape)
  const shared = typingsShared(shape, [...CONCEPTS, ...AWS_CONCEPTS].filter((other) => !others.has(other.id)).map((other) => other.name))
  const onTheWayToAName = new Set([...typings, ...shared])
  return {
    draft: rowOf(command),
    typings,
    ofTwoWords: typingsOfTwoWords(shape).filter((typed) => !onTheWayToAName.has(typed)),
    shared,
    leads: (list, toAddAShape, typed) => {
      const to = leadsTo(listsOf(list).now, typed, toAddAShape).to
      return to && rowOf(to)
    },
    led: (list, toAddAShape, typed) => {
      const was = leadsTo(listsOf(list).before, typed, toAddAShape)
      return { ...(was.first ? { first: rowOf(was.first) } : {}), ...(was.to ? { to: rowOf(was.to) } : {}) }
    },
    // After the key that adds a shape, a shape whose name was begun takes the row from a command, as every shape does.
    begunAfterTheKey: (toAddAShape, typed, first) => toAddAShape && first !== undefined && whatRowIs(first.id).kind === 'command' && fold(command.title).startsWith(typed),
    ofACloudPack: (id) => clouds.has(id),
    cameAfterTheCloudPacks: (id) => afterTheClouds(id) || cameAfterEveryPack(id),
    // The pair of a line is laid behind the table of pairs where the test file stands in for that table.
    ...(aPairCanBeLaid() ? { withThePair: <T>(pair: Pair, ask: () => T): T => withThePairLaid({ ...pair, why: 'Laid in memory, to ask the lists with it.' }, ask) } : {}),
  }
}

/** The lines of one draft for the four lists of commands by both doors; one line where it stands in no list. */
export function listsLinesOf(draft: Draft, beside: readonly string[] = []): string[] {
  const askings = askingsOf(draft, beside)
  return askings === undefined ? ['lists: the reader takes no shape of this file: it stands in no list of commands and nothing is asked.'] : listsLines(askings)
}

/** The interface and the door as every other test reads them: the classic UI, opened for anything. */
export function asTheListsWere(): void {
  chooseShell('full')
  listOpened({ toAddAShape: false })
}
