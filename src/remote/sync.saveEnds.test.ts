// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { borrowDocument } from '../export/capture'
import { createDocument } from '../model/defaults'
import { sameDrawing, withStageGaps } from '../model/stageGaps'
import { storeys } from '../model/testing/drawing'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { NAME } from '../name.mjs'
import { isHeldByWorkspace } from '../persistence/replace'
import { stillOnStage, useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { useRemote } from './status'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { Stream, neverAnswered, workspace } from './testkit'

/**
 * Every end of a save, against a step back to the drawing that the file was last known to hold.
 *
 * A person types a name (B) and the tab sends it. The save ends in one of the ways of `ENDINGS`. The person goes
 * back to the first name (Storeys), by typing it or by Undo, while the save is under way or after it has ended,
 * and then stays, takes another diagram or leaves the page. Each place of that table is walked, and what the tab
 * then asked of the workspace and told the person is held to the line that `PLACES` has for it. Each place is
 * walked again with the diagram inside a shape opened after the step back, and with that diagram open before the
 * edit and left after the step back: it comes to the same line.
 */

/** How the save of the first edit ends. */
interface Ending {
  name: string
  /** The stream is down and another hand has written into the file: the tab stands on the older version. */
  behind?: boolean
  /** What becomes of the first save, where the workspace does not simply take it. */
  first?: '201' | '404' | '422' | '500' | '500 after' | 'dropped' | 'dropped after' | 'never' | 'no JSON'
  /** What the workspace answers every save of this place, and (404) every look at the file. */
  always?: '404' | '422'
  /** The look at the file that follows the first save gets no answer. */
  lookFails?: boolean
}

const ENDINGS: Ending[] = [
  { name: '200' },
  { name: '201', first: '201' },
  { name: '404, once', first: '404' },
  { name: '404, from then on', always: '404' },
  { name: '409', behind: true },
  { name: '409, the look at the file unanswered', behind: true, lookFails: true },
  { name: '422, once', first: '422' },
  { name: '422, every time', always: '422' },
  { name: '500, the file took nothing', first: '500' },
  { name: '500, the file took it', first: '500 after' },
  { name: 'dropped, the file saw nothing', first: 'dropped' },
  { name: 'dropped, the file took it', first: 'dropped after' },
  { name: 'never answered', first: 'never' },
  { name: '200, a body that is no JSON', first: 'no JSON' },
]
const MOMENTS = ['under way', 'ended'] as const
const BACKS = ['typed', 'Undo'] as const
const NEXTS = ['stays', 'another diagram', 'page left'] as const
/** The diagram inside the shape b: opened after the step back, or open before the edit and left after the step back. */
const INSIDES = ['inside opened', 'inside left'] as const

/** The sentences that the tab says in these places, each by a short name. */
const SENTENCES: Record<string, string> = {
  TRYING: `This diagram could not be saved to the workspace. ${NAME.display} keeps trying; check that the server is still running.`,
  WAITED: `This diagram could not be saved to the workspace. ${NAME.display} keeps trying.`,
  REFUSED: 'This diagram could not be saved to the workspace. Two files.',
  CHANGED: 'This diagram was changed elsewhere while you were editing, so the latest version was loaded. Your last change was not saved.',
  ANOTHER: 'This tab now shows another diagram, so it is no longer linked to "checkout" in the workspace. It is kept in this browser from here on.',
  LAST: 'Your last change to "checkout" was not saved to the workspace. The diagram is kept: File, Reopen previous.',
  GONE: '"checkout" is no longer in the workspace, so this copy is no longer saved there. It is kept in this browser from here on.',
  KEPT: 'The diagram you were working on is kept: File, Reopen previous.',
}
const shortOf = new Map(Object.entries(SENTENCES).map(([short, sentence]) => [sentence, short]))

/** Every sentence that the tab raised in the place that is walked, in order. */
const said: string[] = []
const heard = new Set<number>()
useUI.subscribe((state) => {
  for (const toast of state.toasts) {
    if (heard.has(toast.id)) continue
    heard.add(toast.id)
    said.push(toast.message)
  }
})

/** What a place comes to, by the parts of the line that `seen` writes of it. */
interface Came {
  sends: string[]
  link: string
  said: string[]
  file: string
  held: string
}
function parts(line: string): Came {
  const [sends, link, told, file, held] = line.split(' / ')
  const list = (words: string): string[] => (words === '-' ? [] : words.split(' '))
  return { sends: list(sends), link, said: list(told), file, held }
}

/** Whether every entry of `few` stands in `many`, in its order. */
function within(few: string[], many: string[]): boolean {
  let at = 0
  for (const entry of many) if (at < few.length && entry === few[at]) at += 1
  return at === few.length
}

/**
 * What every place of the table comes to, in the words of `seen`. A line that stands alone is what the link did
 * when it knew a document as one object, and does today. Of two lines the first is what it did then and the
 * second what it does today. The lines of then were written by this walk, run once on the link as it was then (its
 * sync.ts, rebase.ts and glide.ts in the place of today's); the row below holds today's link to each line of today.
 * With the diagram inside a shape opened or left after the step back, the link as it was then came in every place
 * to the line that it came to without, with room and without room: the row holds today's link to the same.
 * The lines of a save that is never answered are today's alone: the tab ends that save after eight seconds and
 * sends the diagram again, where the link as it was then waited for the answer without end.
 */
const PLACES: Record<string, string | [then: string, today: string]> = {
  '200; under way; typed; stays': 'B:1 Storeys:2 / saved / - / Storeys / -',
  '200; under way; typed; another diagram': 'B:1 Storeys:2+ / idle / ANOTHER / Storeys / held',
  '200; under way; typed; page left': 'B:1 | Storeys:2 / saved / - / Storeys / -',
  '200; under way; Undo; stays': 'B:1 Storeys:2 / saved / - / Storeys / -',
  '200; under way; Undo; another diagram': ['B:1 / idle / ANOTHER / B / held', 'B:1 Storeys:2+ / idle / ANOTHER / Storeys / held'],
  '200; under way; Undo; page left': 'B:1 | Storeys:2 / saved / - / Storeys / -',
  '200; ended; typed; stays': 'B:1 Storeys:2 / saved / - / Storeys / -',
  '200; ended; typed; another diagram': 'B:1 Storeys:2+ / idle / ANOTHER KEPT / Storeys / held',
  '200; ended; typed; page left': 'B:1 Storeys:2+ | / saved / - / Storeys / -',
  '200; ended; Undo; stays': 'B:1 Storeys:2 / saved / - / Storeys / -',
  '200; ended; Undo; another diagram': 'B:1 Storeys:2+ / idle / ANOTHER KEPT / Storeys / held',
  '200; ended; Undo; page left': 'B:1 Storeys:2+ | / saved / - / Storeys / -',
  '201; under way; typed; stays': 'B:1 Storeys:2 / saved / - / Storeys / -',
  '201; under way; typed; another diagram': 'B:1 Storeys:2+ / idle / ANOTHER / Storeys / held',
  '201; under way; typed; page left': 'B:1 | Storeys:2 / saved / - / Storeys / -',
  '201; under way; Undo; stays': 'B:1 Storeys:2 / saved / - / Storeys / -',
  '201; under way; Undo; another diagram': ['B:1 / idle / ANOTHER / B / held', 'B:1 Storeys:2+ / idle / ANOTHER / Storeys / held'],
  '201; under way; Undo; page left': 'B:1 | Storeys:2 / saved / - / Storeys / -',
  '201; ended; typed; stays': 'B:1 Storeys:2 / saved / - / Storeys / -',
  '201; ended; typed; another diagram': 'B:1 Storeys:2+ / idle / ANOTHER KEPT / Storeys / held',
  '201; ended; typed; page left': 'B:1 Storeys:2+ | / saved / - / Storeys / -',
  '201; ended; Undo; stays': 'B:1 Storeys:2 / saved / - / Storeys / -',
  '201; ended; Undo; another diagram': 'B:1 Storeys:2+ / idle / ANOTHER KEPT / Storeys / held',
  '201; ended; Undo; page left': 'B:1 Storeys:2+ | / saved / - / Storeys / -',
  '404, once; under way; typed; stays': 'B:1 / idle / GONE / Storeys / -',
  '404, once; under way; typed; another diagram': 'B:1 Storeys:1+ / idle / ANOTHER / Storeys / held',
  '404, once; under way; typed; page left': 'B:1 | / idle / GONE / Storeys / -',
  '404, once; under way; Undo; stays': 'B:1 / idle / GONE / Storeys / -',
  '404, once; under way; Undo; another diagram': ['B:1 / idle / ANOTHER / Storeys / held', 'B:1 Storeys:1+ / idle / ANOTHER / Storeys / held'],
  '404, once; under way; Undo; page left': 'B:1 | / idle / GONE / Storeys / -',
  '404, once; ended; typed; stays': 'B:1 / idle / GONE / Storeys / -',
  '404, once; ended; typed; another diagram': 'B:1 / idle / GONE KEPT / Storeys / not held',
  '404, once; ended; typed; page left': 'B:1 | / idle / GONE / Storeys / -',
  '404, once; ended; Undo; stays': 'B:1 / idle / GONE / Storeys / -',
  '404, once; ended; Undo; another diagram': 'B:1 / idle / GONE KEPT / Storeys / not held',
  '404, once; ended; Undo; page left': 'B:1 | / idle / GONE / Storeys / -',
  '404, from then on; under way; typed; stays': 'B:1 / idle / GONE / none / -',
  '404, from then on; under way; typed; another diagram': 'B:1 Storeys:1+ / idle / ANOTHER LAST / none / not held',
  '404, from then on; under way; typed; page left': 'B:1 | / idle / GONE / none / -',
  '404, from then on; under way; Undo; stays': 'B:1 / idle / GONE / none / -',
  '404, from then on; under way; Undo; another diagram': ['B:1 / idle / ANOTHER / none / held', 'B:1 Storeys:1+ / idle / ANOTHER LAST / none / not held'],
  '404, from then on; under way; Undo; page left': 'B:1 | / idle / GONE / none / -',
  '404, from then on; ended; typed; stays': 'B:1 / idle / GONE / none / -',
  '404, from then on; ended; typed; another diagram': 'B:1 / idle / GONE KEPT / none / not held',
  '404, from then on; ended; typed; page left': 'B:1 | / idle / GONE / none / -',
  '404, from then on; ended; Undo; stays': 'B:1 / idle / GONE / none / -',
  '404, from then on; ended; Undo; another diagram': 'B:1 / idle / GONE KEPT / none / not held',
  '404, from then on; ended; Undo; page left': 'B:1 | / idle / GONE / none / -',
  '409; under way; typed; stays': 'B:1 / saved / CHANGED / Storeys / -',
  '409; under way; typed; another diagram': 'B:1 Storeys:1+ / idle / ANOTHER LAST / Storeys / not held',
  '409; under way; typed; page left': 'B:1 | / saved / CHANGED / Storeys / -',
  '409; under way; Undo; stays': 'B:1 / saved / CHANGED / Storeys / -',
  '409; under way; Undo; another diagram': ['B:1 / idle / ANOTHER / Storeys / held', 'B:1 Storeys:1+ / idle / ANOTHER LAST / Storeys / not held'],
  '409; under way; Undo; page left': 'B:1 | / saved / CHANGED / Storeys / -',
  '409; ended; typed; stays': ['B:1 Storeys:2 / saved / - / Storeys / -', 'B:1 / saved / - / Storeys / -'],
  '409; ended; typed; another diagram': ['B:1 Storeys:2+ / idle / ANOTHER KEPT / Storeys / held', 'B:1 / idle / ANOTHER / Storeys / held'],
  '409; ended; typed; page left': ['B:1 Storeys:2+ | / saved / - / Storeys / -', 'B:1 | / saved / - / Storeys / -'],
  '409; ended; Undo; stays': 'B:1 / saved / - / Storeys / -',
  '409; ended; Undo; another diagram': 'B:1 / idle / ANOTHER / Storeys / held',
  '409; ended; Undo; page left': 'B:1 | / saved / - / Storeys / -',
  '409, the look at the file unanswered; under way; typed; stays': 'B:1 / error / - / Storeys / -',
  '409, the look at the file unanswered; under way; typed; another diagram': 'B:1 Storeys:1+ / idle / ANOTHER LAST / Storeys / not held',
  '409, the look at the file unanswered; under way; typed; page left': 'B:1 | / error / - / Storeys / -',
  '409, the look at the file unanswered; under way; Undo; stays': 'B:1 / error / - / Storeys / -',
  '409, the look at the file unanswered; under way; Undo; another diagram': ['B:1 / idle / ANOTHER / Storeys / held', 'B:1 Storeys:1+ / idle / ANOTHER LAST / Storeys / not held'],
  '409, the look at the file unanswered; under way; Undo; page left': 'B:1 | / error / - / Storeys / -',
  '409, the look at the file unanswered; ended; typed; stays': 'B:1 Storeys:1 / saved / CHANGED / Storeys / -',
  '409, the look at the file unanswered; ended; typed; another diagram': 'B:1 Storeys:1+ / idle / ANOTHER LAST / Storeys / not held',
  '409, the look at the file unanswered; ended; typed; page left': 'B:1 Storeys:1+ | / saved / CHANGED / Storeys / -',
  '409, the look at the file unanswered; ended; Undo; stays': ['B:1 / saved / - / Storeys / -', 'B:1 Storeys:1 / saved / CHANGED / Storeys / -'],
  '409, the look at the file unanswered; ended; Undo; another diagram': ['B:1 / idle / ANOTHER / Storeys / held', 'B:1 Storeys:1+ / idle / ANOTHER LAST / Storeys / not held'],
  '409, the look at the file unanswered; ended; Undo; page left': ['B:1 | / saved / - / Storeys / -', 'B:1 Storeys:1+ | / saved / CHANGED / Storeys / -'],
  '422, once; under way; typed; stays': 'B:1 Storeys:1 / saved / REFUSED / Storeys / -',
  '422, once; under way; typed; another diagram': 'B:1 Storeys:1+ / idle / ANOTHER / Storeys / held',
  '422, once; under way; typed; page left': 'B:1 | Storeys:1 / saved / REFUSED / Storeys / -',
  '422, once; under way; Undo; stays': 'B:1 / saved / REFUSED / Storeys / -',
  '422, once; under way; Undo; another diagram': 'B:1 / idle / ANOTHER / Storeys / held',
  '422, once; under way; Undo; page left': 'B:1 | / saved / REFUSED / Storeys / -',
  '422, once; ended; typed; stays': 'B:1 Storeys:1 / saved / REFUSED / Storeys / -',
  '422, once; ended; typed; another diagram': 'B:1 Storeys:1+ / idle / REFUSED ANOTHER / Storeys / held',
  '422, once; ended; typed; page left': 'B:1 Storeys:1+ | / saved / REFUSED / Storeys / -',
  '422, once; ended; Undo; stays': 'B:1 / saved / REFUSED / Storeys / -',
  '422, once; ended; Undo; another diagram': 'B:1 / idle / REFUSED ANOTHER / Storeys / held',
  '422, once; ended; Undo; page left': 'B:1 | / saved / REFUSED / Storeys / -',
  '422, every time; under way; typed; stays': 'B:1 Storeys:1 Storeys:1 Storeys:1 / error "Two files." / REFUSED / Storeys / -',
  '422, every time; under way; typed; another diagram': 'B:1 Storeys:1+ / idle / ANOTHER LAST / Storeys / not held',
  '422, every time; under way; typed; page left': 'B:1 | Storeys:1 Storeys:1 Storeys:1 / error "Two files." / REFUSED / Storeys / -',
  '422, every time; under way; Undo; stays': 'B:1 / saved / REFUSED / Storeys / -',
  '422, every time; under way; Undo; another diagram': 'B:1 / idle / ANOTHER / Storeys / held',
  '422, every time; under way; Undo; page left': 'B:1 | / saved / REFUSED / Storeys / -',
  '422, every time; ended; typed; stays': 'B:1 Storeys:1 Storeys:1 Storeys:1 Storeys:1 / error "Two files." / REFUSED / Storeys / -',
  '422, every time; ended; typed; another diagram': 'B:1 Storeys:1+ / idle / REFUSED ANOTHER LAST / Storeys / not held',
  '422, every time; ended; typed; page left': 'B:1 Storeys:1+ | Storeys:1 Storeys:1 Storeys:1 / error "Two files." / REFUSED / Storeys / -',
  '422, every time; ended; Undo; stays': 'B:1 / saved / REFUSED / Storeys / -',
  '422, every time; ended; Undo; another diagram': 'B:1 / idle / REFUSED ANOTHER / Storeys / held',
  '422, every time; ended; Undo; page left': 'B:1 | / saved / REFUSED / Storeys / -',
  '500, the file took nothing; under way; typed; stays': 'B:1 Storeys:1 / saved / TRYING / Storeys / -',
  '500, the file took nothing; under way; typed; another diagram': 'B:1 Storeys:1+ / idle / ANOTHER / Storeys / held',
  '500, the file took nothing; under way; typed; page left': 'B:1 | Storeys:1 / saved / TRYING / Storeys / -',
  '500, the file took nothing; under way; Undo; stays': ['B:1 / saved / TRYING / Storeys / -', 'B:1 Storeys:1 / saved / TRYING / Storeys / -'],
  '500, the file took nothing; under way; Undo; another diagram': ['B:1 / idle / ANOTHER / Storeys / held', 'B:1 Storeys:1+ / idle / ANOTHER / Storeys / held'],
  '500, the file took nothing; under way; Undo; page left': ['B:1 | / saved / TRYING / Storeys / -', 'B:1 | Storeys:1 / saved / TRYING / Storeys / -'],
  '500, the file took nothing; ended; typed; stays': 'B:1 Storeys:1 / saved / TRYING / Storeys / -',
  '500, the file took nothing; ended; typed; another diagram': 'B:1 Storeys:1+ / idle / TRYING ANOTHER / Storeys / held',
  '500, the file took nothing; ended; typed; page left': 'B:1 Storeys:1+ | / saved / TRYING / Storeys / -',
  '500, the file took nothing; ended; Undo; stays': ['B:1 / saved / TRYING / Storeys / -', 'B:1 Storeys:1 / saved / TRYING / Storeys / -'],
  '500, the file took nothing; ended; Undo; another diagram': ['B:1 / idle / TRYING ANOTHER / Storeys / held', 'B:1 Storeys:1+ / idle / TRYING ANOTHER / Storeys / held'],
  '500, the file took nothing; ended; Undo; page left': ['B:1 | / saved / TRYING / Storeys / -', 'B:1 Storeys:1+ | / saved / TRYING / Storeys / -'],
  '500, the file took it; under way; typed; stays': 'B:1 Storeys:2 / saved / TRYING / Storeys / -',
  '500, the file took it; under way; typed; another diagram': 'B:1 Storeys:1+ / idle / ANOTHER LAST / B / not held',
  '500, the file took it; under way; typed; page left': 'B:1 | Storeys:2 / saved / TRYING / Storeys / -',
  '500, the file took it; under way; Undo; stays': ['B:1 / saved / TRYING / B / -', 'B:1 Storeys:2 / saved / TRYING / Storeys / -'],
  '500, the file took it; under way; Undo; another diagram': ['B:1 / idle / ANOTHER / B / held', 'B:1 Storeys:1+ / idle / ANOTHER LAST / B / not held'],
  '500, the file took it; under way; Undo; page left': ['B:1 | / saved / TRYING / B / -', 'B:1 | Storeys:2 / saved / TRYING / Storeys / -'],
  '500, the file took it; ended; typed; stays': 'B:1 Storeys:2 / saved / TRYING / Storeys / -',
  '500, the file took it; ended; typed; another diagram': 'B:1 Storeys:2+ / idle / TRYING ANOTHER / Storeys / held',
  '500, the file took it; ended; typed; page left': 'B:1 Storeys:2+ | / saved / TRYING / Storeys / -',
  '500, the file took it; ended; Undo; stays': ['B:1 / saved / TRYING / B / -', 'B:1 Storeys:2 / saved / TRYING / Storeys / -'],
  '500, the file took it; ended; Undo; another diagram': ['B:1 / idle / TRYING ANOTHER / B / held', 'B:1 Storeys:2+ / idle / TRYING ANOTHER / Storeys / held'],
  '500, the file took it; ended; Undo; page left': ['B:1 | / saved / TRYING / B / -', 'B:1 Storeys:2+ | / saved / TRYING / Storeys / -'],
  'dropped, the file saw nothing; under way; typed; stays': 'B:1 Storeys:1 / saved / TRYING / Storeys / -',
  'dropped, the file saw nothing; under way; typed; another diagram': 'B:1 Storeys:1+ / idle / ANOTHER / Storeys / held',
  'dropped, the file saw nothing; under way; typed; page left': 'B:1 | Storeys:1 / saved / TRYING / Storeys / -',
  'dropped, the file saw nothing; under way; Undo; stays': ['B:1 / saved / TRYING / Storeys / -', 'B:1 Storeys:1 / saved / TRYING / Storeys / -'],
  'dropped, the file saw nothing; under way; Undo; another diagram': ['B:1 / idle / ANOTHER / Storeys / held', 'B:1 Storeys:1+ / idle / ANOTHER / Storeys / held'],
  'dropped, the file saw nothing; under way; Undo; page left': ['B:1 | / saved / TRYING / Storeys / -', 'B:1 | Storeys:1 / saved / TRYING / Storeys / -'],
  'dropped, the file saw nothing; ended; typed; stays': 'B:1 Storeys:1 / saved / TRYING / Storeys / -',
  'dropped, the file saw nothing; ended; typed; another diagram': 'B:1 Storeys:1+ / idle / TRYING ANOTHER / Storeys / held',
  'dropped, the file saw nothing; ended; typed; page left': 'B:1 Storeys:1+ | / saved / TRYING / Storeys / -',
  'dropped, the file saw nothing; ended; Undo; stays': ['B:1 / saved / TRYING / Storeys / -', 'B:1 Storeys:1 / saved / TRYING / Storeys / -'],
  'dropped, the file saw nothing; ended; Undo; another diagram': ['B:1 / idle / TRYING ANOTHER / Storeys / held', 'B:1 Storeys:1+ / idle / TRYING ANOTHER / Storeys / held'],
  'dropped, the file saw nothing; ended; Undo; page left': ['B:1 | / saved / TRYING / Storeys / -', 'B:1 Storeys:1+ | / saved / TRYING / Storeys / -'],
  'dropped, the file took it; under way; typed; stays': 'B:1 Storeys:2 / saved / TRYING / Storeys / -',
  'dropped, the file took it; under way; typed; another diagram': 'B:1 Storeys:1+ / idle / ANOTHER LAST / B / not held',
  'dropped, the file took it; under way; typed; page left': 'B:1 | Storeys:2 / saved / TRYING / Storeys / -',
  'dropped, the file took it; under way; Undo; stays': ['B:1 / saved / TRYING / B / -', 'B:1 Storeys:2 / saved / TRYING / Storeys / -'],
  'dropped, the file took it; under way; Undo; another diagram': ['B:1 / idle / ANOTHER / B / held', 'B:1 Storeys:1+ / idle / ANOTHER LAST / B / not held'],
  'dropped, the file took it; under way; Undo; page left': ['B:1 | / saved / TRYING / B / -', 'B:1 | Storeys:2 / saved / TRYING / Storeys / -'],
  'dropped, the file took it; ended; typed; stays': 'B:1 Storeys:2 / saved / TRYING / Storeys / -',
  'dropped, the file took it; ended; typed; another diagram': 'B:1 Storeys:2+ / idle / TRYING ANOTHER / Storeys / held',
  'dropped, the file took it; ended; typed; page left': 'B:1 Storeys:2+ | / saved / TRYING / Storeys / -',
  'dropped, the file took it; ended; Undo; stays': ['B:1 / saved / TRYING / B / -', 'B:1 Storeys:2 / saved / TRYING / Storeys / -'],
  'dropped, the file took it; ended; Undo; another diagram': ['B:1 / idle / TRYING ANOTHER / B / held', 'B:1 Storeys:2+ / idle / TRYING ANOTHER / Storeys / held'],
  'dropped, the file took it; ended; Undo; page left': ['B:1 | / saved / TRYING / B / -', 'B:1 Storeys:2+ | / saved / TRYING / Storeys / -'],
  'never answered; under way; typed; stays': 'B:1 / error / WAITED / Storeys / -',
  'never answered; under way; typed; another diagram': 'B:1 Storeys:1+ / idle / ANOTHER / Storeys / held',
  'never answered; under way; typed; page left': 'B:1 | Storeys:1+ / saved / - / Storeys / -',
  'never answered; under way; Undo; stays': 'B:1 / error / WAITED / Storeys / -',
  'never answered; under way; Undo; another diagram': 'B:1 Storeys:1+ / idle / ANOTHER / Storeys / held',
  'never answered; under way; Undo; page left': 'B:1 | Storeys:1+ / saved / - / Storeys / -',
  'never answered; ended; typed; stays': 'B:1 B:1 Storeys:2 / saved / WAITED / Storeys / -',
  'never answered; ended; typed; another diagram': 'B:1 B:1 Storeys:2+ / idle / WAITED ANOTHER KEPT / Storeys / held',
  'never answered; ended; typed; page left': 'B:1 B:1 Storeys:2+ | / saved / WAITED / Storeys / -',
  'never answered; ended; Undo; stays': 'B:1 B:1 Storeys:2 / saved / WAITED / Storeys / -',
  'never answered; ended; Undo; another diagram': 'B:1 B:1 Storeys:2+ / idle / WAITED ANOTHER KEPT / Storeys / held',
  'never answered; ended; Undo; page left': 'B:1 B:1 Storeys:2+ | / saved / WAITED / Storeys / -',
  '200, a body that is no JSON; under way; typed; stays': 'B:1 Storeys:2 / saved / TRYING / Storeys / -',
  '200, a body that is no JSON; under way; typed; another diagram': 'B:1 Storeys:1+ / idle / ANOTHER LAST / B / not held',
  '200, a body that is no JSON; under way; typed; page left': 'B:1 | Storeys:2 / saved / TRYING / Storeys / -',
  '200, a body that is no JSON; under way; Undo; stays': ['B:1 / saved / TRYING / B / -', 'B:1 Storeys:2 / saved / TRYING / Storeys / -'],
  '200, a body that is no JSON; under way; Undo; another diagram': ['B:1 / idle / ANOTHER / B / held', 'B:1 Storeys:1+ / idle / ANOTHER LAST / B / not held'],
  '200, a body that is no JSON; under way; Undo; page left': ['B:1 | / saved / TRYING / B / -', 'B:1 | Storeys:2 / saved / TRYING / Storeys / -'],
  '200, a body that is no JSON; ended; typed; stays': 'B:1 Storeys:2 / saved / TRYING / Storeys / -',
  '200, a body that is no JSON; ended; typed; another diagram': 'B:1 Storeys:2+ / idle / TRYING ANOTHER / Storeys / held',
  '200, a body that is no JSON; ended; typed; page left': 'B:1 Storeys:2+ | / saved / TRYING / Storeys / -',
  '200, a body that is no JSON; ended; Undo; stays': ['B:1 / saved / TRYING / B / -', 'B:1 Storeys:2 / saved / TRYING / Storeys / -'],
  '200, a body that is no JSON; ended; Undo; another diagram': ['B:1 / idle / TRYING ANOTHER / B / held', 'B:1 Storeys:2+ / idle / TRYING ANOTHER / Storeys / held'],
  '200, a body that is no JSON; ended; Undo; page left': ['B:1 | / saved / TRYING / B / -', 'B:1 Storeys:2+ | / saved / TRYING / Storeys / -'],
}

/**
 * The three places where today's link asks the workspace once less than it did. The save was turned down because
 * another hand had written, the file's version came onto the stage under the person's name B, and the first name
 * typed back makes the stage that very version: nothing of the person's is left to send, and nothing unsaved is
 * left to say of a diagram that leaves the stage.
 */
const NOTHING_LEFT = ['409; ended; typed; stays', '409; ended; typed; another diagram', '409; ended; typed; page left']

/** Whether a place that came to `now` asks the workspace and tells the person no less than one that came to `then`. */
function noLess(then: Came, now: Came): boolean {
  const asked = within(then.sends, now.sends)
  const told = within(then.said, now.said) && (now.link === then.link || then.link === 'saved')
  return asked && told && (now.held === then.held || now.held === 'not held')
}

/** Whether `now` differs from `then` only by one save less of what the file holds already, and by the sentence that goes with unsaved work. */
function nothingLeft(then: Came, now: Came): boolean {
  const unsaid = then.said.filter((sentence) => !now.said.includes(sentence))
  const same = now.link === then.link && now.file === then.file && now.held === then.held
  return same && within(now.sends, then.sends) && then.sends.length === now.sends.length + 1 && within(now.said, then.said) && unsaid.every((sentence) => sentence === 'KEPT')
}

describe('every end of a save, against a step back to the drawing that the file was last known to hold', () => {
  const FIRST_SAVE_MS = 700
  const TEN_SECONDS = 10_000
  const tick = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)

  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  /** Lays room under the middle layer of the diagram on the stage: the same drawing, another document. */
  function layRoom(gap: number): void {
    const before = useDoc.getState().doc
    const laid = withStageGaps(before, { mid: gap })
    expect(sameDrawing(laid, before)).toBe(true)
    useDoc.getState().setLayerGap('mid', gap)
  }

  /**
   * One place of the table, walked on a workspace that takes a save only on the version its file has; `room`: room
   * is laid under a layer before the step back and other room after it; `inside`: the diagram inside the shape b
   * is opened after the step back, or is open before the edit and left after the step back. What the place comes
   * to, in one line of five parts:
   * - every save that the tab asked for: the name it carried, the version it named, `+` where it outlives the
   *   page; `|` stands where the page was left, so that what is before it went out at once;
   * - where the link stands, with the words of the workspace where it has them;
   * - what the person was told, by the short names of `SENTENCES`;
   * - the name that the file holds at the end (none: the workspace has the diagram no more);
   * - where another diagram took the stage: whether persistence was told that the workspace holds the diagram as
   *   it left the stage.
   */
  async function seen(ending: Ending, moment: (typeof MOMENTS)[number], back: (typeof BACKS)[number], next: (typeof NEXTS)[number], room = false, inside: (typeof INSIDES)[number] | null = null): Promise<string> {
    const server = workspace({ checkout: storeys() })
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    if (inside === 'inside left') expect(useDoc.getState().enterDiagram('b')).toBe(true)
    useUI.setState({ toasts: [] })
    said.length = 0
    if (ending.behind) {
      for (const stream of Stream.open) stream.readyState = 0
      const held = server.holds('checkout')!
      server.change('checkout', { ...held, nodes: { ...held.nodes, a: { ...held.nodes.a, label: 'by another' } } })
    }

    const sends: string[] = []
    let first = ending.first ?? null
    let lookFails = ending.lookFails === true
    let gate: Promise<void> | null = null
    let opens = (): void => undefined
    const ask = globalThis.fetch
    const no = (status: number, error: string): Response => new Response(JSON.stringify({ error }), { status })
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) !== '/api/diagrams/checkout') return ask(input, init)
      if (init?.method !== 'PUT') {
        if (ending.always === '404') return no(404, 'Not here.')
        if (!lookFails) return ask(input, init)
        lookFails = false
        throw new TypeError('Failed to fetch')
      }
      const name = (JSON.parse(String(init.body)) as { name: string }).name
      const version = (init.headers as Record<string, string>)['If-Match'].replace(/"/g, '')
      sends.push(`${name}:${version}${init.keepalive ? '+' : ''}`)
      const kind = first
      first = null
      if (gate) await gate
      if (ending.always === '404') return no(404, 'Not here.')
      if (ending.always === '422') return no(422, 'Two files.')
      if (kind === null) return ask(input, init)
      if (kind === 'never') return neverAnswered(init)
      if (kind === 'dropped') throw new TypeError('Failed to fetch')
      if (kind === '404') return no(404, 'Not here.')
      if (kind === '422') return no(422, 'Two files.')
      if (kind === '500') return no(500, 'The server failed.')
      const answer = await ask(input, init)
      if (kind === 'dropped after') throw new TypeError('Failed to fetch')
      if (kind === '500 after') return no(500, 'The server failed.')
      if (kind === 'no JSON') return new Response('saved', { status: 200 })
      return new Response(await answer.text(), { status: answer.ok ? 201 : answer.status })
    })

    const underWay = moment === 'under way'
    if (underWay) {
      gate = new Promise<void>((resolve) => {
        opens = resolve
      })
    }
    useDoc.getState().renameDocument('B')
    await tick(FIRST_SAVE_MS)
    // A save that is never answered is ended by the tab and sent again: half a minute passes, and the second one is answered.
    if (!underWay && ending.first === 'never') await tick(3 * TEN_SECONDS)

    if (room) layRoom(120)
    if (back === 'typed') useDoc.getState().renameDocument('Storeys')
    else useDoc.getState().undo()
    if (room) layRoom(300)
    if (inside === 'inside opened') expect(useDoc.getState().enterDiagram('b')).toBe(true)
    if (inside === 'inside left') expect(useDoc.getState().exitDiagram()).toBe('b')
    const last = useDoc.getState().doc
    if (next === 'another diagram') useDoc.getState().setDocument(createDocument('Something else'))
    if (next === 'page left') {
      window.dispatchEvent(new Event('pagehide'))
      await tick(0)
      sends.push('|')
    }
    opens()
    gate = null
    await tick(TEN_SECONDS)

    const remote = useRemote.getState()
    const line = [
      sends.join(' ') || '-',
      remote.refused === null ? remote.state : `${remote.state} "${remote.refused}"`,
      said.map((sentence) => shortOf.get(sentence) ?? JSON.stringify(sentence)).join(' ') || '-',
      ending.always === '404' ? 'none' : server.holds('checkout')!.name,
      next !== 'another diagram' ? '-' : isHeldByWorkspace(last) ? 'held' : 'not held',
    ].join(' / ')
    disconnectFromWorkspace()
    vi.unstubAllGlobals()
    vi.clearAllTimers()
    return line
  }

  it('comes in every place to the line that the table holds: what the link did when it knew a document as one object, or no less asked of the workspace and told the person, or once less asked where nothing is left to send; and room laid around the step back changes nothing, but that Undo after a refusal is then asked of the workspace too; and the diagram inside a shape, opened or left after the step back, changes nothing', async () => {
    const other: string[] = []
    for (const ending of ENDINGS)
      for (const moment of MOMENTS)
        for (const back of BACKS)
          for (const next of NEXTS) {
            const place = [ending.name, moment, back, next].join('; ')
            const held = PLACES[place]
            const [then, today] = typeof held === 'string' ? [held, held] : held
            const now = await seen(ending, moment, back, next)
            if (now !== today) other.push(`${place}: ${now}, for ${today}`)
            // A name typed back makes another document of the same drawing: the link does with it what it did, to the letter. Undo may do more.
            const allowed = NOTHING_LEFT.includes(place) ? nothingLeft(parts(then), parts(today)) : back === 'Undo' ? noLess(parts(then), parts(today)) : today === then
            if (!allowed) other.push(`${place}: less than it did: ${today}, for ${then}`)

            const withRoom = await seen(ending, moment, back, next, true)
            // After a refusal the link takes only the very document of the file for held, and room makes another of it.
            const asksAgain = back === 'Undo' && ending.name.startsWith('422') && noLess(parts(today), parts(withRoom))
            if (withRoom !== now && !asksAgain) other.push(`${place}: with room ${withRoom}, for ${now}`)

            // Opening or leaving the diagram inside a shape is no edit and no word of what the file holds.
            for (const inside of INSIDES) {
              const also = await seen(ending, moment, back, next, false, inside)
              if (also !== now) other.push(`${place}; ${inside}: ${also}, for ${now}`)
              const alsoWithRoom = await seen(ending, moment, back, next, true, inside)
              if (alsoWithRoom !== withRoom) other.push(`${place}; ${inside}: with room ${alsoWithRoom}, for ${withRoom}`)
            }
          }
    expect(other).toEqual([])
    expect(Object.keys(PLACES)).toHaveLength(ENDINGS.length * MOMENTS.length * BACKS.length * NEXTS.length)
  }, 120_000)
})

describe('a save that is made as the tab goes out of sight', () => {
  const TEN_SECONDS = 10_000
  const tick = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
  const store = () => useDoc.getState()
  const written = (doc: ArchDocument): string => serializeDocument(doc)

  /** The two ways in which a browser says that the tab goes out of sight. */
  const LEAVES: Record<string, () => void> = {
    'the page is left': () => void window.dispatchEvent(new Event('pagehide')),
    'the tab is hidden': () => {
      const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
      document.dispatchEvent(new Event('visibilitychange'))
      hidden.mockRestore()
    },
  }
  const WAYS = Object.keys(LEAVES)

  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  /**
   * A linked diagram, with an edit of the person's that is not sent yet where `edited`. An export takes the stage
   * and lays another background on the drawing, as a picture does. The tab goes out of sight `times` times, and
   * before each time after the first the export spreads the layers further, as a clip does from frame to frame.
   * Then the export hands the drawing back. What is told: under the export, the saves that the workspace took and
   * whether its file holds the drawing as the export found it; right after the hand-back, whether the stage holds
   * the found document with the steps of Undo that it had, and whether the unsaved mark is off over a file that
   * holds another drawing; and once things are quiet, where the link, the mark and the file stand.
   */
  async function exported(edited: boolean, times: number, leave: () => void) {
    const server = workspace({ checkout: storeys() })
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    if (edited) store().renameDocument('Mine')
    const found = store().doc
    const steps = store().past
    const { background, layerSpacing } = found.settings
    const fileHolds = (doc: ArchDocument): boolean => written(server.holds('checkout')!) === written(doc)
    const asItWas = (): boolean => stillOnStage(found) && store().past.length === steps.length && store().past.every((step, at) => step === steps[at])
    let under: { saves: number; fileAsFound: boolean }
    useUI.getState().setExporting(true)
    const loan = borrowDocument((draft) => {
      draft.settings.background = background
      draft.settings.layerSpacing = layerSpacing
    })
    try {
      loan.change((draft) => {
        draft.settings.background = '#ffffff'
      })
      for (let time = 0; time < times; time++) {
        if (time > 0) {
          loan.change((draft) => {
            draft.settings.layerSpacing += 40
          })
        }
        leave()
        await tick(50)
      }
      under = { saves: server.written.length, fileAsFound: fileHolds(found) }
    } finally {
      loan.giveBack()
      useUI.getState().setExporting(false)
    }
    const back = { asItWas: asItWas(), markOffOverAnotherDrawing: !store().dirty && !fileHolds(store().doc) }
    await tick(TEN_SECONDS)
    const quiet = { link: useRemote.getState().state, mark: store().dirty, asItWas: asItWas(), fileHoldsStage: fileHolds(store().doc), saves: server.written.length }
    return { under, back, quiet }
  }

  describe('while an export has the stage', () => {
    it.each(WAYS)('sends nothing where the file holds the drawing as the export found it, and nothing once the export has ended: %s', async (way) => {
      const { under, quiet } = await exported(false, 1, LEAVES[way])
      expect(under).toEqual({ saves: 0, fileAsFound: true })
      expect(quiet).toEqual({ link: 'saved', mark: false, asItWas: true, fileHoldsStage: true, saves: 0 })
    })

    it.each(WAYS)('sends an edit that was not sent yet once, as the export found the drawing, and nothing once the export has ended: %s', async (way) => {
      const { under, quiet } = await exported(true, 1, LEAVES[way])
      expect(under).toEqual({ saves: 1, fileAsFound: true })
      expect(quiet).toEqual({ link: 'saved', mark: false, asItWas: true, fileHoldsStage: true, saves: 1 })
    })

    it.each(WAYS)('sends no more where the tab goes out of sight twice under one export: %s', async (way) => {
      for (const edited of [false, true]) {
        const { under, quiet } = await exported(edited, 2, LEAVES[way])
        expect(under).toEqual({ saves: edited ? 1 : 0, fileAsFound: true })
        expect(quiet.saves).toBe(under.saves)
        disconnectFromWorkspace()
      }
    })

    it.each(WAYS)('leaves the stage, the steps of Undo, the unsaved mark and the link as the same export leaves them with the tab in sight: %s', async (way) => {
      for (const edited of [false, true]) {
        const inSight = await exported(edited, 0, LEAVES[way])
        disconnectFromWorkspace()
        for (const times of [1, 2]) {
          const { back, quiet } = await exported(edited, times, LEAVES[way])
          expect(back).toEqual({ asItWas: true, markOffOverAnotherDrawing: false })
          expect(quiet).toEqual(inSight.quiet)
          disconnectFromWorkspace()
        }
      }
    })
  })

  it.each(WAYS)('sends the half move of a drag that is still held, with no export: %s', async (way) => {
    const server = workspace({ checkout: storeys() })
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    store().begin()
    store().updateNode('a', { position: { x: 300, z: 0 } })
    LEAVES[way]()
    await tick(TEN_SECONDS)
    expect([server.written, server.holds('checkout')!.nodes.a.position.x]).toEqual([['checkout'], 300])
    store().commit()
  })

  describe('while an export that lays nothing on the drawing has the stage and a gesture of the person is held', () => {
    /** The wait of the link before it sends an edit, and before it asks again about a save that had to wait. */
    const SAVE_DELAY = 600
    /** A gesture with one change in it and nothing else waiting: begun before the export, or under it. */
    const HELD = [
      { gesture: 'a shape dragged before the export began', under: false, change: () => store().updateNode('a', { position: { x: 300, z: 0 } }) },
      { gesture: 'a slider of the settings pulled under the export', under: true, change: () => store().updateSettings({ layerSpacing: 200 }) },
    ]
    const ROWS = HELD.flatMap((held) => WAYS.map((way) => ({ ...held, way })))

    it.each(ROWS)('sends the change within the usual wait after the gesture has ended, and says saved only then: $gesture, $way', async ({ under, change, way }) => {
      const server = workspace({ checkout: storeys() })
      expect(await openWorkspaceDiagram('checkout')).toBe(true)
      const fileHoldsStage = (): boolean => written(server.holds('checkout')!) === written(store().doc)
      const told = () => ({ saves: server.written, link: useRemote.getState().state, mark: store().dirty, fileHoldsStage: fileHoldsStage() })
      let savedSaidOverAnotherDrawingWhileHeld: boolean
      if (under) useUI.getState().setExporting(true)
      store().begin()
      try {
        change()
        useUI.getState().setExporting(true)
        LEAVES[way]()
        await tick(50)
        savedSaidOverAnotherDrawingWhileHeld = (useRemote.getState().state === 'saved' || !store().dirty) && !fileHoldsStage()
      } finally {
        store().commit()
        useUI.getState().setExporting(false)
      }
      await tick(SAVE_DELAY + 50)
      const sent = { saves: ['checkout'], link: 'saved', mark: false, fileHoldsStage: true }
      expect({ savedSaidOverAnotherDrawingWhileHeld, ...told() }).toEqual({ savedSaidOverAnotherDrawingWhileHeld: false, ...sent })
      await tick(TEN_SECONDS)
      expect(told()).toEqual(sent)
    })
  })
})
