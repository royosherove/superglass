import { accept, checkExtension, forgetExtensions, list, offer, putBack, setOn, takeOut } from './client'
import { EXTENSION_LIMITS, parseExtension, serializeExtension } from './format'
import type { Extension } from './format'
import { kindOf, workOf } from './kinds'
import { known } from './known'
import { hasTaker, takenIds, troubleOf } from './taking'

/**
 * The test kit of extensions: holds a kind to what every kind promises. The kinds' seats call `holdKind` from a
 * test of their own, with their real taker registered; it throws, with a sentence, at the first thing that does
 * not hold. No test runner is imported here: a thrown error fails a test in any of them.
 *
 * What it holds:
 * - every example passes the door, is offered (and shows nowhere), passes the door again as itself when it is
 *   read back as the app keeps it, is added (taken in), changed (in place where the taker gives `change`, else
 *   given back and taken in), switched off and on, taken out and put back, and at the end everything is as it
 *   was before: the list, what is taken in, and the kind's own lists (`lists`);
 * - every hostile file is refused with at least one sentence and changes nothing;
 * - the kind's `says` is one sentence;
 * - where the kind's row says what loads its contract's words (`contractText`), there are words;
 * - what the app ships is held too: `builtIn` is the kind's seat's own function, which holds every built-in
 *   member to the contract THAT member is written to (a built-in view is code: a row and its parts; a built-in
 *   set of pictures passes the very check an added set passes). A kind whose `builtIn()` names members and
 *   whose seat gave no such function fails.
 */

export interface HoldKindOptions {
  /** Holds every member the app ships to its contract; throws where one does not hold. */
  builtIn?: () => void | Promise<void>
  /** The files the kind's seat ships: each must pass. */
  examples: readonly { name: string; extension: unknown }[]
  /** Files that must be refused. */
  hostile: readonly { name: string; extension: unknown }[]
  /**
   * The kind's own lists, as plain data (the rows of the strip, the sets of the registry): read before and after
   * each example and held equal, so that what was taken in left nothing behind.
   */
  lists?: () => unknown
  /** How an example is changed for the try; the default gives it another name. */
  change?: (extension: Extension) => unknown
}

function fail(kind: string, sentence: string): never {
  throw new Error(`holdKind("${kind}"): ${sentence}`)
}

const text = (value: unknown): string => JSON.stringify(value) ?? 'undefined'

/** One sentence: it ends as a sentence does, has no line break, and no second sentence hides a list in it. */
export function isOneSentence(value: unknown): boolean {
  return typeof value === 'string' && value.trim() === value && value.length >= 8 && value.length <= 240 && /[.!?]$/.test(value) && !/[\n\r]/.test(value)
}

/**
 * What the app writes of a kept extension must pass its own door again, as itself: a file its own door refused
 * or read as something else would cost a person what they added at the next start. Answers what is wrong, or null.
 */
function lostWhenReadBack(kept: Extension): string | null {
  const again = parseExtension(serializeExtension(kept), { kept: true })
  if (!again.ok) return `does not pass the door when it is read back as it is kept: ${again.problems.join(' ')}`
  return text(again.extension) === text(kept) ? null : 'is not itself when it is read back as it is kept: the kind\'s check makes something else of its own answer.'
}

export async function holdKind(kind: string, options: HoldKindOptions): Promise<void> {
  const row = kindOf(kind)
  if (!row) fail(kind, 'the kind is not registered.')
  const work = await workOf(kind)

  // What the app ships.
  const builtIn = row.builtIn()
  for (const member of builtIn) {
    if (typeof member.id !== 'string' || member.id.startsWith('x-')) fail(kind, `the built-in member "${member.id}" has an id that begins with "x-": that prefix is an extension's.`)
    if (typeof member.name !== 'string' || member.name.trim() === '') fail(kind, `the built-in member "${member.id}" has no name.`)
  }
  if (builtIn.length > 0 && !options.builtIn) {
    fail(kind, `the kind names ${builtIn.length} built-in members and no "builtIn" function was given to hold them to their contract.`)
  }
  await options.builtIn?.()

  const contract = await row.contractText?.()
  if (contract !== undefined && (typeof contract !== 'string' || contract.trim() === '')) {
    fail(kind, 'the row\'s "contractText" answers no text: an agent would be given nothing to write a member from.')
  }

  if (options.examples.length === 0) fail(kind, 'no example was given: a kind ships at least one file that passes.')
  if (!hasTaker(kind)) fail(kind, 'no taker is registered for the kind, so nothing can be taken in: register the kind\'s taker before the kit is called.')

  await forgetExtensions()
  const listsBefore = text(options.lists?.())

  for (const example of options.examples) {
    const said = (sentence: string): never => fail(kind, `the example "${example.name}" ${sentence}`)
    const read = await checkExtension(example.extension)
    if (!read.ok) said(`did not pass the door: ${read.problems.join(' ')}`)
    else {
      const { id } = read.extension
      if (read.extension.kind !== kind) said(`is of the kind "${read.extension.kind}".`)
      const sentence = work.says(read.extension.content as never)
      if (!isOneSentence(sentence)) said(`has a "says" that is not one sentence: ${text(sentence)}`)

      // Offered: kept, and shown nowhere.
      const offered = await offer(example.extension, 'agent')
      if (!offered.ok) said(`could not be offered: ${offered.error}`)
      else if (offered.what !== 'offered' || offered.extension.accepted) said('was not kept as offered: a new extension waits for the person.')
      else {
        const lost = lostWhenReadBack(offered.extension)
        if (lost) said(lost)
      }
      if (takenIds().includes(id)) said('was taken in while it was only offered.')
      if (text(options.lists?.()) !== listsBefore) said('changed the kind\'s lists while it was only offered.')

      // Added: taken in.
      const added = await accept(id)
      if (!added.ok) said(`could not be added: ${added.error}`)
      if (!takenIds().includes(id)) said(`was not taken in when it was added${troubleOf(id) ? ` (it ${troubleOf(id)})` : ''}.`)

      // Changed: in place, or given back and taken in, and still there.
      const next = options.change ? options.change(read.extension) : { ...read.extension, name: `${read.extension.name.slice(0, EXTENSION_LIMITS.name - 2)} 2` }
      const changed = await offer(next, 'agent')
      if (!changed.ok) said(`could not be changed: ${changed.error} ${(changed.problems ?? []).join(' ')}`)
      else if (changed.what !== 'changed') said(`was "${changed.what}" by a change after it was added, not "changed".`)
      if (!takenIds().includes(id)) said(`was not there after a change${troubleOf(id) ? ` (it ${troubleOf(id)})` : ''}.`)

      // Put back: the state before the change.
      const back = await putBack(id)
      if (!back.ok) said(`could not be put back after a change: ${back.error}`)
      const now = known().find((entry) => entry.id === id)?.extension
      if (!now || text(now.content) !== text(read.extension.content) || now.name !== read.extension.name) said('was not what it had been after "Put back".')
      if (!takenIds().includes(id)) said('was not there after "Put back".')

      // Off and on.
      const off = await setOn(id, false)
      if (!off.ok) said(`could not be switched off: ${off.error}`)
      if (takenIds().includes(id)) said('was still taken in after it was switched off.')
      if (text(options.lists?.()) !== listsBefore) said('left something in the kind\'s lists after it was switched off.')
      const on = await setOn(id, true)
      if (!on.ok) said(`could not be switched on: ${on.error}`)
      if (!takenIds().includes(id)) said('was not taken in again when it was switched on.')

      // Taken out, and everything as it was.
      const out = await takeOut(id)
      if (!out.ok) said(`could not be taken out: ${out.error}`)
      if (takenIds().includes(id)) said('was still taken in after it was taken out.')
      if (list().some((entry) => entry.id === id)) said('was still listed after it was taken out.')
      if (text(options.lists?.()) !== listsBefore) said('left something in the kind\'s lists after it was taken out.')
    }
    await forgetExtensions()
  }

  for (const hostile of options.hostile) {
    const said = (sentence: string): never => fail(kind, `the hostile file "${hostile.name}" ${sentence}`)
    let read: Awaited<ReturnType<typeof checkExtension>>
    try {
      read = await checkExtension(hostile.extension)
    } catch (error) {
      said(`made the door throw: ${error instanceof Error ? error.message : String(error)}`)
      return
    }
    if (read.ok) said('passed the door.')
    else if (read.problems.length === 0 || read.problems.some((problem) => typeof problem !== 'string' || problem.trim() === '')) said('was refused without a sentence.')
    const offered = await offer(hostile.extension, 'agent')
    if (offered.ok) said('was kept on the shelf.')
    if (list().length !== 0 || takenIds().length !== 0) said('left something on the shelf or in the app.')
    if (text(options.lists?.()) !== listsBefore) said('changed the kind\'s lists.')
    const fresh: Record<string, unknown> = {}
    if (fresh.polluted !== undefined || Object.keys(Object.prototype).length !== 0) said('reached Object.prototype.')
  }
  await forgetExtensions()
}
