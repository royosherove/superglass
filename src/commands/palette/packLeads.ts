import { readingsOf } from '../../find/asOneWord'
import { conceptById } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { cameAfterEveryPack, ofAPackAfter } from '../../testing/cameAfterAPack'
import { MAKER_SHAPES } from '../../testing/makerPacks'
import { libraryEntries, searchLibrary } from '../../ui/rail/library'
import { fold } from '../fuzzy'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { endsAJoinedWord, foundHow, isNamedShape, isOnlyDescribed, known, readsWhatIsMeant, whatRowIs } from './order'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/**
 * What the walks of newly added shapes share (./cloudLeads.test.ts, ./openFactoryLeads.test.ts, ./namedServicesLeads.test.ts, ./makerPacksLeads.test.ts): each types every beginning
 * of the new shapes' words into the list of commands and into the Library, and where a new shape leads it makes the list a second time without the new
 * shapes, which is the list as it was before they came.
 */

/**
 * The shapes that came after the packs of the older walks: the services of a cloud maker and the shapes of the pack "Network" (builtin/network). A list as
 * it was before an older pack came has none of them either, so what an older walk says led is what led then.
 */
const MAKERS_SHAPES: ReadonlySet<string> = new Set(MAKER_SHAPES.map((shape) => shape.id))
/** The five shapes for measures and limits of the pack "Architecture" (builtin/architecture), which came after the pack "Network": a walk of an older pack reads none of them either. */
const MEASURES: ReadonlySet<string> = new Set(['gauge', 'metric', 'counter', 'rate', 'threshold'])
const ofAPackAfterTheMakers = ofAPackAfter('gcp')
/**
 * Whether a shape came after the services of the cloud makers: a measure, a shape of a pack that the order of arrival (`CAME_LATER` of
 * src/model/arrivals.ts) names after the last pack of a maker, or a shape that came to a pack after the first set of that pack, which is after
 * every pack. A walk of an older pack reads no shape of them, in the list as it is now either: what that walk says is what its pack moved. A pack
 * that is new is named in that order, a shape that is added to a pack with a first set is past that set: neither needs a line here.
 */
const ofThePackThatCameLast = (shape: string): boolean => MEASURES.has(shape) || ofAPackAfterTheMakers(shape) || cameAfterEveryPack(shape)
const shapeCameLater = (shape: string): boolean => MAKERS_SHAPES.has(shape) || ofThePackThatCameLast(shape)
const shapeOf = (command: Command): string => command.id.replace('insert.concept.', '')
const cameLater = (command: Command): boolean => shapeCameLater(shapeOf(command))

/** A list on the whole registry for each typing: the time of a test is not the measure here. The longest of these walks, of the makers' packs (./makerPacksWalks.ts), takes about a minute for each of its four lists of commands, each in a test file of its own. */
export const AS_LONG_AS_IT_TAKES = 900_000

/** Every beginning of what is said, from its first letter to the whole, as a person types it: in small letters, with no blank at the end. */
export const beginningsOf = (said: string): string[] => Array.from({ length: said.length }, (_, at) => said.slice(0, at + 1).trimEnd())
/** A name or a label whole, and each of its later words alone: “cloud account” and “account”. */
export const fromEachWord = (said: string): string[] => fold(said).split(' ').map((_, at, words) => words.slice(at).join(' '))
/** Each typing once: every beginning of everything said and of each of its later words alone. */
export const typingsOf = (said: readonly string[]): string[] => [...new Set(said.flatMap(fromEachWord).flatMap(beginningsOf))]

/** Every beginning of every word of the hints of these shapes, each once: the Library searches a hint too. */
export const hintTypingsOf = (shapes: readonly string[]): string[] => [
  ...new Set(
    shapes
      .flatMap((shape) => fold(conceptById(shape)?.hint ?? '').split(/[^\p{L}\p{N}]+/u))
      .filter((word) => word !== '')
      .flatMap(beginningsOf),
  ),
]

/**
 * What a typing leads to: the first row, or the first row that can run where the first is greyed; nothing where only scattered letters found it.
 * It gives way where only an everyday word found it in the classic UI's Basic: there it stands under every row that holds the word (`withByWords` of ./model.ts);
 * and wherever words of its title typed as one found it (`theWordBeforeWordsAsOne` of ./order.ts). Where only letters in it were found, it gives way to a row
 * that has the word whole (`aWholeWordBeforeLetters`), and to no other: `givesWayTo` says which. Found only with the hyphens of the typing as breaks between
 * words (`readingsOf` of src/find/asOneWord.ts) it gives way to a row that is written so.
 */
export function leadsTo(commands: readonly Command[], typed: string, toAddAShape: boolean): { first?: Command; to?: Command; givesWay?: boolean; letters?: boolean; wholeWord?: boolean; apart?: boolean; described?: boolean; joined?: boolean; named?: boolean } {
  const rows = listed(commands, typed, [], toAddAShape)
  const led = rows[0]?.enabled ? rows[0] : rows.find((row) => row.enabled)
  const givesWay = led?.asOne !== undefined || (led?.also !== undefined && !readsWhatIsMeant())
  const apart = led !== undefined && readingsOf(typed).length > 1 && foundHow(known(led.command), typed)?.match.loose !== false
  const [read] = readingsOf(typed)
  const how = led && foundHow(known(led.command), read)
  const described = how != null && isOnlyDescribed({ ...how, row: led! }, read)
  const joined = how != null && endsAJoinedWord(how)
  const named = how != null && isNamedShape({ ...how, row: led! }, read)
  return { first: rows[0]?.command, to: led?.scattered ? undefined : led?.command, givesWay, letters: led?.letters, wholeWord: led?.wholeWord, apart, described, joined, named }
}
type Led = ReturnType<typeof leadsTo>

/**
 * True where what led before holds a typed word only in what is said about its shape, or only as the end of a joined word of its title, and what leads now has
 * each whole in its title (`aNameBeforeADescription` and `aWholeWordBeforeLetters` of ./order.ts).
 */
export const isNamedOverLess = (was: Led, now: Led): boolean => (was.described === true || was.joined === true) && now.named === true

/** True where what led before gives way to what leads now: by the rules of `leadsTo`. */
export const givesWayTo = (was: Led, now: Led): boolean => was.givesWay === true || (was.letters === true && now.wholeWord === true) || (was.apart === true && now.apart === false)

/**
 * What each typing leads to in the list as it is now, kept for as long as a test file runs: a walk asks for it once for each set of new shapes, and it is
 * the same for every set. Kept by what makes a list: the interface, the state, the door, how many commands the list offers, and the typing.
 */
const KEPT = new Map<string, Led>()

/** What a typing leads to in the list as it is now, in the interface chosen and the state entered: the list is made only where nothing is kept. */
export function leadsNow(now: readonly Command[], typed: string, shell: Shell, state: ListState, toAddAShape: boolean): Command | undefined {
  return ledNow(now, typed, shell, state, toAddAShape).to
}

function ledNow(now: readonly Command[], typed: string, shell: Shell, state: ListState, toAddAShape: boolean): Led {
  const key = JSON.stringify([shell, state, toAddAShape, now.length, typed])
  const led = KEPT.get(key) ?? leadsTo(now, typed, toAddAShape)
  KEPT.set(key, led)
  return led
}

/** The typings that lead to a new shape in the list of commands where another row led before it came, each with what led: a row that gives way did not lead. */
export function ledElsewhere(typings: readonly string[], isNew: (command: Command) => boolean, shell: Shell, state: ListState, toAddAShape: boolean, cameAfter = cameLater): string[] {
  chooseShell(shell)
  enter(state)
  const now = offered().filter((command) => isNew(command) || !ofThePackThatCameLast(shapeOf(command)))
  const before = now.filter((command) => !isNew(command) && !cameAfter(command))
  return typings.flatMap((typed) => {
    const led = ledNow(now, typed, shell, state, toAddAShape)
    const leads = led.to
    if (leads === undefined || !isNew(leads)) return []
    const was = leadsTo(before, typed, toAddAShape)
    // After “/” a shape whose name was begun takes the row from a command, as every shape does (`aShapeBegunLeads` of ./order.ts).
    const begunAfterTheKey = toAddAShape && was.first !== undefined && whatRowIs(was.first.id).kind === 'command' && fold(leads.title).startsWith(typed)
    return was.to === undefined || givesWayTo(was, led) || begunAfterTheKey ? [] : [`${typed}: ${was.to.id} -> ${leads.id}`]
  })
}

/**
 * The typings for which the Library leads with another shape than it led with before the new shapes came, under the older shape that led.
 * A name that is only found with its words typed as one did not lead: it gives way to every other match.
 */
export function ledInTheLibrary(typings: readonly string[], isNew: (shape: string) => boolean, cameAfter = shapeCameLater): Record<string, string[]> {
  const now = libraryEntries().filter((entry) => isNew(entry.id) || !ofThePackThatCameLast(entry.id))
  const before = now.filter((entry) => !isNew(entry.id) && !cameAfter(entry.id))
  const best = (entries: typeof now, typed: string): string | undefined => {
    const found = searchLibrary(entries, typed)
    return found.bestBy?.endsWith('as one') ? undefined : found.entries[found.best]?.id
  }
  const led: Record<string, string[]> = {}
  for (const typed of typings) {
    const was = best(before, typed)
    if (was !== undefined && was !== best(now, typed)) (led[was] ??= []).push(typed)
  }
  return led
}
