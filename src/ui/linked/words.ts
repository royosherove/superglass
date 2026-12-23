import { LINK_ADDRESS_SAYS } from '../../model/linkAddress'
import { shortLabel } from '../../model/labelCut'
import { oneLine, withoutLoneHalves } from '../../model/line'
import { dayWithYear, whenSaid } from '../../model/whenSaid'
import { NAME } from '../../name.mjs'
import type { LinkedFinding, LinkedRefusal, LinkedWhy } from '../../remote/linked'
import type { HostEnd } from './hostEnd'
import type { MetCopy, WhichCopy } from './opened'

/**
 * Every word of the question that is asked before a linked diagram is downloaded from the web, what the app says
 * of a kept copy, and the one sentence for each thing that can come of asking the server.
 */

/**
 * The titles of the commands about the copy that the workspace keeps of a linked diagram, as the list of commands
 * shows them and as the app's sentences name them.
 */
/** The name of the list of the copies that the workspace keeps: its command's title, and its window's. */
const KEPT_COPIES = 'Kept copies of linked diagrams'

export const COPY_COMMANDS = {
  check: 'Check the linked diagram for changes',
  update: 'Update the linked diagram',
  previous: 'Use the previous copy of the linked diagram',
  itself: 'Check the linked diagram when I go inside',
  forget: 'Forget the copy of the linked diagram',
  list: `${KEPT_COPIES}…`,
} as const

/** The name of the button that says no to a download. */
const NOT_NOW = 'Not now'

export const QUESTION = {
  title: 'Download a linked diagram?',
  titleJustLinked: 'Download from the address you just linked?',
  host: 'This shape links to a diagram on the web, at this host:',
  hostJustLinked: 'This shape now links to a diagram on the web, at this host:',
  linkStays: `“${NOT_NOW}” downloads nothing and keeps the new link. Undo brings the old link back.`,
  hostNamedByHost: 'The host of the linked address names this one instead, at this host:',
  address: 'The whole address:',
  addressBelow: 'The whole address is below what is in view. Scroll down to read it.',
  lookAlike: "This host's name has letters that can look like others. It is shown as the computer reads it.",
  does: `${NAME.possessive} server on this computer asks this host for the file now, keeps a copy in this workspace and opens the copy in a new tab.`,
  later: `After that, when you go inside a shape that links to this address, it asks this host whether the diagram has changed, once a day at the most. A changed diagram is downloaded and kept beside your copy, which stays as it is until you update it. To switch that off, choose “${COPY_COMMANDS.itself}” in the list of commands or in the shape's menu.`,
  no: NOT_NOW,
  yes: 'Download',
  downloading: 'Downloading…',
  stop: 'Stop',
  close: 'Close',
  sentOnTo: 'The host names another address, at this host:',
  askInstead: 'Ask about that address instead',
  linkInstead: 'Link this shape to that address',
  keptUnopened: 'The copy is kept in this workspace. Go inside the shape again to open it.',
} as const

/** Why a button of the question did not take a press: the question says it beside its buttons. */
export const WAITS = {
  pointer: 'This button came up where the pointer already was, so the press was not taken. Move the pointer, or press another part of the button.',
  brought: 'The end of the other host’s name was out of view, so the press was not taken. It is in view now: read it, then press again.',
  'no-room': 'The end of the other host’s name does not fit in view, so the button takes no press. Make the window taller or zoom out, then press again.',
  covered: 'A message lies over the end of the other host’s name, so the button takes no press. Close the message, then press again.',
} as const satisfies Record<'pointer' | Exclude<HostEnd, 'shown'>, string>

/**
 * What the app says where a press linked a shape to the address a host named and no question follows to say so.
 * It names the shape. The app's own words stand first and the host last: a line that is cut short loses the
 * host, never those words.
 */
export function linkChangedSays(shape: string, host: string): string {
  return `The link of ${shapeSaid(shape)} was changed, and Undo brings the old link back. It now links to ${host}.`
}

/** What the app says where its own server has not answered the look for a kept copy in the time the look has. */
export const SERVER_SILENT = `${NAME.possessive} server on this computer has not answered, so nothing was opened and nothing was downloaded.`

/**
 * The same where a kept copy of that address opens in a tab of its own: it stands before the copy's line, which
 * names the host. The copy is on the stage by then, so it names the drawing that the shape is in: Undo is there.
 */
export function linkChangedToCopySays(shape: string, drawing: string): string {
  return `The link of ${shapeSaid(shape)} in ${quoted(shortLabel(drawing))} was changed to this address, and Undo there brings the old link back.`
}

/** Whether a host is shown with letters written out (`xn--…`): its name has letters that are not plain ASCII. */
export function hasLookAlikeLetters(host: string): boolean {
  return host.split('.').some((label) => label.startsWith('xn--'))
}

/**
 * When a copy was downloaded. The app's one way of saying a moment speaks of the past of this year, so a time
 * ahead of the clock, which only a file from elsewhere names, and a day of another year are said as their date.
 */
function whenOf(copy: Pick<MetCopy, 'fetched'>, now: number): string {
  const at = new Date(copy.fetched)
  if (copy.fetched > now || at.getFullYear() !== new Date(now).getFullYear()) return dayWithYear(at)
  return whenSaid(at.toISOString(), new Date(now))
}

/**
 * Who downloaded a kept copy, as far as the app knows. Of a copy that neither the person nor this server
 * downloaded no time is named: when the workspace's folder says it was downloaded is somebody else's word.
 */
export function whoseDownload(copy: Pick<MetCopy, 'own' | 'here' | 'fetched'>, now: number): string {
  if (copy.own) return `your download of ${whenOf(copy, now)}`
  return copy.here ? `this server’s download of ${whenOf(copy, now)}` : 'not checked against the address'
}

/**
 * Every mark that can pass for a quotation mark: the ones Unicode names so, in every script, and the marks that
 * look like one alone or two side by side (the grave and the acute accent, the modifier letters, the Hebrew
 * marks, the primes, the ornaments and the ditto mark).
 */
const QUOTATION_MARKS = /[\p{Quotation_Mark}`\u00b4\u02b9\u02ba\u02bc\u02ca\u02dd\u02ee\u05f3\u05f4\u2032-\u2037\u2057\u275b-\u275e\u3003]+/gu

/** What cannot be seen in a text and can still move it: the controls and the format marks. */
const UNSEEN = /[\p{Cc}\p{Cf}]/gu

/**
 * A diagram's name between the app's own quotation marks. Its writer chose it, so it is said as one plain line:
 * no mark that turns the direction of the text, nothing that cannot be seen, every run of quotation marks one
 * apostrophe, and every run of spaces and line separators one space. No name ends the quotation to the eye and
 * goes on in the app's voice.
 */
function quoted(name: string): string {
  return `“${oneLine(name).replace(UNSEEN, '').replace(QUOTATION_MARKS, "'").replace(/\p{Z}+/gu, ' ').trim()}”`
}

/** A shape as a sentence of the app names it: by its name, as much of it as a sentence says back, or as "the shape" where it has none. */
function shapeSaid(name: string): string {
  const said = quoted(withoutLoneHalves(shortLabel(name)))
  return said === '“”' ? 'the shape' : said
}

/**
 * The app's line once a kept copy is on the stage: the app's own words first, then the host, the diagram's name
 * last. Where the line is cut short, the cut costs a text that somebody else wrote and never the app's words.
 */
export function keptLine(host: string, copy: MetCopy, now: number): string {
  return `Kept in this workspace, ${whoseDownload(copy, now)}, from ${host}: ${quoted(copy.name)}.`
}

/** What the options of a Diagram shape say of the copy that the workspace keeps of its address. */
export function copyLine(copy: MetCopy, now: number): string {
  return `A copy is kept in this workspace, ${whoseDownload(copy, now)}: ${quoted(copy.name)}.`
}

/** What the page's own reader says of an answer that is no diagram after all. */
export const ANSWER_IS_NO_DIAGRAM = `What the server sent is not ${NAME.withArticle} diagram, so nothing was opened.`

/** What a host's own status says, in a person's words where it is one a person meets. */
function hostSaid(status: number): string {
  if (status === 404 || status === 410) return `The host has nothing at this address (it answered ${status}).`
  if (status === 401 || status === 403) return `The host wants a sign-in for this address (it answered ${status}). ${NAME.display} sends none.`
  return `The host answered ${status} and sent no diagram.`
}

const CANNOT_WRITE = 'The server could not write into the folder of linked diagrams in this workspace'

const SAYS: Record<Exclude<LinkedWhy, 'refused-address' | 'host-said'>, string> = {
  'needs-this-computer': `This ${NAME.display} server answers other computers too. A linked diagram is downloaded only by a server that answers this computer alone.`,
  'needs-the-app': "The server took this request for another program's, not this page's, and downloaded nothing.",
  'not-public': 'The name of that host leads to this computer or to a private network, not to the web.',
  busy: 'The server is asking a host about a linked diagram just now. Try again when that has ended.',
  'too-many': 'The server downloads or checks 6 linked diagrams a minute and 60 an hour at the most, whoever asks. Try again later.',
  'not-reached': 'The host could not be reached, or it did not send the whole diagram within 20 seconds.',
  'sends-on': `The diagram is not at this address: the host names another place. ${NAME.display} asked nothing of that place.`,
  'wrong-type': 'What is at this address is no diagram file: the host says it is another kind of thing, such as a web page.',
  packed: 'The host sent the file compressed, though it was asked not to, so it was not read.',
  'too-many-pieces': `The host sent the file in too many tiny pieces, and ${NAME.display} stopped reading it.`,
  'too-large': `What is at this address is larger than 10 MB, as it came or as ${NAME.display} would keep it. That is the most a linked diagram may weigh.`,
  'not-a-diagram': `What is at this address is not ${NAME.withArticle} diagram.`,
  newer: `What is at this address was made by a newer ${NAME.display} than this one.`,
  failed: 'Something went wrong on the server, and nothing was downloaded.',
  'no-server': `No ${NAME.display} server that downloads linked diagrams answers here.`,
  'no-copy': 'No copy of this diagram is kept: go inside the shape to download it.',
  full: `The folder of linked diagrams in this workspace is full, so nothing was downloaded. To make room, choose “${COPY_COMMANDS.list}” in the list of commands and forget copies that you no longer need, or empty its folder .linked.`,
  'cannot-keep': `${CANNOT_WRITE}, so nothing was kept or changed.`,
  'no-next': `No changed diagram waits to be taken: choose “${COPY_COMMANDS.check}” first.`,
  'no-previous': `No earlier copy of this diagram is kept: one is kept each time you choose “${COPY_COMMANDS.update}”.`,
  'not-put-back':
    'The folder “.linked” of the workspace could not be written, and not every file could be put back where it was. Nothing was removed: your copy is in that folder, whole, but it may lie under another name. docs/running.md says how to bring it back.',
  'not-removed': 'The server could not remove every file of the copy from the folder .linked of this workspace. Remove what is left there by hand.',
}

/**
 * What "previous" brings. The two kept copies change places each time it is chosen, so the row and the hint
 * name the copy that would come, by the one that stands in the copy's place now. Where the page cannot tell
 * which that is, they are worded to be true of both.
 */
const BROUGHT: Record<WhichCopy | 'either', { row: (host: string) => string; hint: string }> = {
  updated: { row: (host) => `Use the previous copy from ${host}`, hint: 'The copy from before the last update' },
  previous: { row: (host) => `Use the updated copy from ${host} again`, hint: 'The updated copy, which you stepped back from' },
  either: {
    row: (host) => `Use the other kept copy from ${host}`,
    hint: 'The other of the two kept copies: the one from before the last update, or the updated one after a step back',
  },
}

/** What the list of commands says after the title of "previous": the copy that it would bring. */
export function previousHint(inPlace: WhichCopy | undefined): string {
  return BROUGHT[inPlace ?? 'either'].hint
}

/** The same as rows of a Diagram shape's own menu, where they name the host. */
export const COPY_ROWS = {
  check: (host: string): string => `Check ${host} for changes`,
  stop: (host: string): string => `Stop asking ${host}`,
  itself: (host: string): string => `Check ${host} when I go inside`,
  update: (host: string): string => `Update from ${host}`,
  previous: (host: string, inPlace: WhichCopy | undefined): string => BROUGHT[inPlace ?? 'either'].row(host),
  forget: (host: string): string => `Forget the copy from ${host}…`,
} as const

/** What the app says while a check asks, of one that a person stopped, and of a change that was found and does not wait to be taken any more. */
export const CHECK_SAYS = {
  asking: (host: string): string => `Asking ${host} whether the diagram has changed… Choose “${COPY_COMMANDS.check}” again to stop.`,
  stopped: 'Stopped. Nothing was changed.',
  notKept: 'Changed online, but the changed diagram is not kept here any more. Check again in a minute.',
} as const

/**
 * What the app says once a person switched on or off that it checks a linked diagram by itself. The yes is for
 * the address, so the lines speak of every shape that links to it.
 */
export const ITSELF_SAYS = {
  on: (host: string): string => `Going inside a shape that links to this address now asks ${host} whether the diagram has changed, once a day at the most, and keeps a changed diagram beside your copy.`,
  off: (host: string): string => `Going inside a shape that links to this address no longer asks ${host}. Your copy stays as it is.`,
} as const

/** How the app begins what the server found out less than a minute ago and answers again, with nobody asked now. */
const A_MOMENT_AGO = 'Checked a moment ago:'

/** A sentence as it goes on after the app's own words and a colon: its first letter small. No sentence of a refusal begins with a name. */
const goingOn = (sentence: string): string => `${sentence.charAt(0).toLowerCase()}${sentence.slice(1)}`

/**
 * What a check found. A change is offered and never taken by itself, so the sentence names what takes it. It
 * ends with the host, so the changes of two hosts are two sentences, and a line that is cut short loses the
 * host and no word of the app.
 */
export function findingSays(host: string, finding: Pick<LinkedFinding, 'found' | 'soon'>): string {
  if (finding.found === 'same') return finding.soon ? `${A_MOMENT_AGO} no change.` : `No change at ${host}.`
  const changed = finding.soon ? `${A_MOMENT_AGO} changed online.` : 'Changed online.'
  return `${changed} “${COPY_COMMANDS.update}”, in the list of commands or in the shape's menu, opens it in a new tab. It is at ${host}.`
}

function notChecked(refusal: LinkedRefusal, copy: MetCopy | undefined, now: number): string {
  if (refusal.why === 'not-reached') return `Not reached today: the copy you have ${copy?.own ? `is from ${whenOf(copy, now)}` : 'stays as it is'}.`
  return refusal.why === 'no-copy' || refusal.why === 'no-server' ? refusalSays(refusal) : `${refusalSays(refusal)} The copy you have stays as it is.`
}

/**
 * What the app says of a check that found nothing out. Nothing is lost by it: the copy stays as it is. What the
 * server remembers of an asking inside the last minute is said as that, as a finding is: nobody was asked now.
 */
export function notCheckedSays(refusal: LinkedRefusal, copy: MetCopy | undefined, now: number): string {
  const said = notChecked(refusal, copy, now)
  return refusal.soon ? `${A_MOMENT_AGO} ${goingOn(said)}` : said
}

/** The app's line once the changed diagram is the copy and stands in a tab of its own. */
export function updatedSays(host: string): string {
  return `Updated from ${host}. “${COPY_COMMANDS.previous}” brings the copy before it back.`
}

/**
 * The app's line once the two kept copies changed places: it names the one that is the copy again, or says
 * "the other kept copy" where the page cannot tell which of the two came.
 */
export function previousSays(host: string, came: WhichCopy | undefined): string {
  return `Using the ${came ?? 'other kept'} copy from ${host} again.`
}

/** Why no diagram came, in one or two sentences for the person who asked for it. */
export function refusalSays(refusal: LinkedRefusal): string {
  if (refusal.why === 'refused-address') return LINK_ADDRESS_SAYS[refusal.rule]
  return refusal.why === 'host-said' ? hostSaid(refusal.status) : SAYS[refusal.why]
}

/** What a folder that could not be written left undone, for each of the two words that change the copy. The copy is then as it was. */
const NOT_WRITTEN = {
  update: `${CANNOT_WRITE}, so the changed diagram was not taken. Your copy is as it was.`,
  previous: `${CANNOT_WRITE}, so the earlier copy was not brought back. Your copy is as it was.`,
} as const

/** What a fault says of the two words that change the copy: neither downloads anything, and the page cannot tell which copy is kept after it. */
const STEP_FAILED = 'Something went wrong on the server. Go inside the shape again to see which copy is kept.'

/** Why the copy was not changed, where the changed diagram or the copy before it was asked for and none came. */
export function notChangedSays(word: keyof typeof NOT_WRITTEN, refusal: LinkedRefusal): string {
  if (refusal.why === 'failed') return STEP_FAILED
  return refusal.why === 'cannot-keep' ? NOT_WRITTEN[word] : refusalSays(refusal)
}

/** The app's line where the copy was changed and no tab was opened for it: a shape came in hand, or a label began to be typed, while the server answered. */
export const CHANGED_UNOPENED = 'The copy was changed. Go inside the shape again to open it.'

/** Every word of the question that is asked before the copy that the workspace keeps of a linked diagram is forgotten. It is true where no copy is kept, too. */
export const FORGET = {
  title: 'Forget the copy of this linked diagram?',
  host: 'The linked diagram is at this host:',
  goes: 'Forgetting removes the copy that this workspace keeps of it, together with the earlier copy and any update that was waiting for you. This cannot be undone.',
  after: `After that, going inside the shape asks before it downloads again, and ${NAME.display} no longer checks this address by itself. The shape, its link and a tab that already shows the copy stay.`,
  keep: 'Keep it',
  forget: 'Forget it',
} as const

/** The app's line once the server keeps nothing of the address any more: it removed the copy, or none was kept. */
export const FORGET_SAYS = {
  forgotten: (host: string): string => `Forgot the copy from ${host}. Going inside the shape asks before it downloads again.`,
  none: (host: string): string => `No copy from ${host} was kept in this workspace.`,
} as const

/** A fault tells nothing of the files, so the page cannot say whether the copy is still kept. */
const FORGET_FAILED = 'Something went wrong on the server. The copy may still be kept.'

/** Why the copy was not forgotten. */
export function notForgottenSays(refusal: LinkedRefusal): string {
  return refusal.why === 'failed' ? FORGET_FAILED : refusalSays(refusal)
}

/** Every word of the window that lists the copies of linked diagrams that the workspace keeps. */
export const KEPT_LIST = {
  title: KEPT_COPIES,
  about: 'Every copy that this workspace keeps, the newest download first. Forget asks first, then removes the copy.',
  none: 'This workspace keeps no copy of a linked diagram.',
  more: 'The folder of linked diagrams holds more copies than this list shows.',
  unknown: 'This browser does not know the address of this copy. The host is what the folder of linked diagrams names.',
  wayOut: `To forget it, select a Diagram shape that links to it and choose “${COPY_COMMANDS.forget}”.`,
  itself: 'checked by itself',
  forget: 'Forget',
  forgetFrom: (host: string): string => `Forget the copy from ${host}`,
} as const
