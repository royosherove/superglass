import { MOST_PIXELS_OF_A_SHAPE } from '../art/drawnSize'
import { boundsBrokenIn, notDrawnSays } from '../art/imageText'
import { listedAgain } from '../factory/words/runningFindings'
import { BACKGROUNDS, createDocument, DEFAULT_SETTINGS } from '../model/defaults'
import { saysNoWork } from '../model/saysNoWork'
import type { ArchDocument, Color, ID } from '../model/types'
import { parseDocument } from '../model/validate'
import type { ParsedDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { Theme } from '../store/uiStore'
import { setAsideUnread } from './aside'
import { offersMarkAll } from './listedAgainOffer'
import { isNotADiagram, logRefusal, notify, reason, repairNote, reportRepairs, SET_ASIDE_ROW } from './notify'
import { leaveWorkspaceOf, linkedPlace, listOpened } from './opened'
import { listedPicturesId, listedPicturesIn, listOfOtherWords, readListed } from './otherWords'
import { PICTURES_MISSING, restorePictures, withoutPicture } from './pictures'
import { hasRecent, listRecent, removeRecent, usesRecentStorage } from './recent'
import { keptNote, replaceDocument } from './replace'
import type { Outgoing } from './replace'
import { slotHolds, slotLeftStageAt } from './slot'
import type { RecentDiagram } from './status'

/** Opening diagrams that do not come from a file: pasted or generated text, a blank one, a recent one. */

/** Where the diagram that left the stage is kept, for the message of the one that took its place. The reassurance is only worth the extra sentence when there was something to lose. */
const keptSaid = (outgoing: Outgoing): string => (outgoing.unsaved ? keptNote(outgoing.kept, 'The diagram you were working on') : '')

/** Who opens diagrams in tabs of their own beside the one on the stage, and answers how many it opened: none until the keeper of the tabs says that it does. */
let inTabs: (docs: readonly ArchDocument[]) => number = () => 0

/** The keeper of the tabs says how it opens diagrams beside the one on the stage. */
export function opensInTabs(opener: typeof inTabs): void {
  inTabs = opener
}

/** Who counts the findings about running a drawing that are listed for it: nobody until the part of the window that lists findings says that it does. */
let listedCount: ((doc: ArchDocument) => number) | null = null

/** The part of the window that lists findings says how it counts the ones about running a drawing. This file keeps no adviser of its own. */
export function countsListedAgain(counter: (doc: ArchDocument) => number): void {
  listedCount = counter
}

/**
 * What the message of an opening says once of a drawing that an older copy of the app saved with its key for
 * keeping the findings about running it unlisted: how many of them are listed now, with a space before it. Said
 * only where the key stood, the drawing says how work runs, the interface is the one that lists findings and at
 * least one is listed; the count is asked for nowhere else. Where the count cannot be made, nothing is said: an
 * opening never fails for it.
 */
function listedAgainNote(parsed: ParsedDocument): string {
  if (!parsed.oldQuietKey || listedCount === null || useUI.getState().appMode !== 'factory' || saysNoWork(parsed.doc)) return ''
  try {
    const count = listedCount(parsed.doc)
    return count >= 1 ? ` ${listedAgain(count)}` : ''
  } catch {
    return ''
  }
}

/** The one command that the message of an opening offers: where it counts the findings listed again (`listed`), the command that marks them all as intended on that drawing; none otherwise. */
const markAllOffered = (parsed: ParsedDocument, listed: string, message: string): string | undefined => (listed === '' ? undefined : offersMarkAll(parsed.doc.id, message))

/**
 * Puts the diagrams that were made of a file of another kind before the person: the first on the stage, and each
 * other in a tab of its own beside it for as long as a tab is free. `said` makes the words and their tone of how
 * many were opened, and names the one command that the message offers, where it offers one. Such a diagram lives
 * in no file, so it starts out with unsaved changes. `says`: who says the message.
 */
export function showMade(docs: readonly ArchDocument[], said: (opened: number) => { message: string; tone: 'success' | 'info'; action?: string }, says = notify): void {
  const kept = keptSaid(replaceDocument(docs[0], { unsaved: true }))
  const { message, tone, action } = said(1 + inTabs(docs.slice(1)))
  says(`${message}${kept && ` ${kept}`}`, tone, action)
}

/**
 * Puts a freshly parsed diagram on the stage and says so.
 * A diagram that needed repairs no longer matches where it came from, so it starts out with unsaved changes.
 *
 * @param label how the message names it: a file name, or the diagram's name in quotes
 * @param says who says the message
 */
export function showParsed(parsed: ParsedDocument, label: string, says = notify): Outgoing {
  const outgoing = replaceDocument(parsed.doc, { unsaved: parsed.repairs > 0 })
  reportRepairs(parsed, label)
  const kept = keptSaid(outgoing)
  // An image shape that came without its picture is a blank slab on the stage: said here, where it is noticed.
  const bare = withoutPicture(parsed.doc)
  const pictures = bare === 0 ? '' : bare === 1 ? ' 1 image shape in it has no picture.' : ` ${bare.toLocaleString('en-US')} image shapes in it have no picture.`
  // A picture that is not handed to the browser is a slab with a few words on the stage: said here too, with the reason.
  const notDrawn = notDrawnSays(boundsBrokenIn(parsed.doc, MOST_PIXELS_OF_A_SHAPE), 'in it', MOST_PIXELS_OF_A_SHAPE)
  const listed = listedAgainNote(parsed)
  const message = `Opened ${label}.${repairNote(parsed.repairs, parsed.warnings)}${listed}${pictures}${notDrawn && ` ${notDrawn}`}${kept && ` ${kept}`}`
  says(message, parsed.repairs > 0 || listed !== '' || bare > 0 || notDrawn !== '' ? 'info' : 'success', markAllOffered(parsed, listed, message))
  return outgoing
}

/** Opens a diagram from JSON text. Throws a `DocumentError` (readable message) when it is not one. */
export function openDocumentFromText(json: string): void {
  const parsed = parseDocument(json)
  showParsed(parsed, `"${parsed.doc.name}"`)
}

/**
 * The background a blank diagram starts on under the given interface theme: paper under the light one (ink on
 * drafting vellum), the blueprint under the dark one. Whoever pictures a blank diagram before it exists (the
 * examples browser's card) asks here, so that the picture and the diagram agree.
 */
export function blankDiagramBackground(theme: Theme): Color {
  const paper = BACKGROUNDS.find((preset) => preset.id === 'paper')
  return theme === 'light' && paper ? paper.color : DEFAULT_SETTINGS.background
}

/**
 * A blank diagram on the stage that goes with the interface it is started in (`blankDiagramBackground`). Only
 * the start: from then on the background is a setting of the diagram like any other, saved with it, and
 * switching the theme leaves it alone.
 */
export function blankDocument(): ArchDocument {
  const doc = createDocument()
  doc.settings.background = blankDiagramBackground(useUI.getState().theme)
  return doc
}

/**
 * Replaces the open diagram with a blank one. What was open can be brought back with `reopenPrevious`.
 *
 * A new diagram is drawn before it is told, simulated or observed, so the AI factory interface goes to its Build
 * view (docs/design/ai-factory-core.md, 1.4). This is the only place the view is changed for the person: opening
 * a file, an example or a recent diagram leaves it where it was, and so does this for the interface in use.
 */
export function startNewDocument(): void {
  const { kept } = replaceDocument(blankDocument())
  useUI.getState().setFactoryView('build')
  const note = keptNote(kept)
  notify(`Started a new diagram.${note && ` ${note}`}`)
}

/** The diagrams that can be reopened, most recent first. */
export function recentDiagrams(): RecentDiagram[] {
  return listRecent()
}

/**
 * The browser's one kept drawing (the autosave slot) while this tab stands on a workspace diagram, and the
 * drawing is neither that diagram nor among the recent ones: a workspace diagram took the stage it was on, or the
 * tab began on a workspace diagram's address. It was open lately like any of the recent ones, so it has its row in
 * File, Recent diagrams and can be the previous diagram. In a tab that works on its own the slot is that tab's to
 * write: what it holds is on the stage, or is about to make way for what is. Null in a session that leaves the
 * browser's stored work alone.
 */
export function slotElsewhere(): (NonNullable<ReturnType<typeof slotHolds>> & { leftAt: number }) | null {
  const slot = usesRecentStorage() && linkedPlace() !== null ? slotHolds() : null
  if (!slot || slot.id === useDoc.getState().doc.id || hasRecent(slot.id)) return null
  return { ...slot, leftAt: slotLeftStageAt(slot.id) }
}

export function canReopenPrevious(): boolean {
  return hasRecent() || slotElsewhere() !== null
}

const NO_LONGER_KEPT = 'That diagram is no longer among the recent ones.'

/** A diagram the browser keeps whole, as it is brought back to the stage (`reopen`). */
interface KeptWhole {
  name: string
  text: string
  /** It was kept with changes that were never saved to a file. */
  unsaved: boolean
  /** The document id its largest pictures are kept under, when its text is without them (`pictures.ts`). */
  picturesUnder: ID | null
  /** The technical word whose database keeps those pictures; null for the word that the browser is on. */
  picturesIn: string | null
  /** Takes it out of where it was kept: it is about to be the open diagram, or was set aside. */
  forget: () => void
}

/**
 * Brings back one of the recent diagrams. The diagram that was open takes its place on the list, so nothing is
 * lost and doing it again goes back.
 */
export function openRecent(id: ID): void {
  const entry = [...listRecent(), ...listOfOtherWords()].find((candidate) => candidate.id === id)
  const text = entry ? readListed(id) : null
  if (!entry || text === null) {
    notify(NO_LONGER_KEPT)
    return
  }
  reopen({ name: entry.name, text, unsaved: entry.unsaved, picturesUnder: listedPicturesId(id), picturesIn: listedPicturesIn(id), forget: () => removeRecent(id) })
}

/**
 * Brings the browser's one kept drawing back to the stage of a tab that stands elsewhere (`slotElsewhere`). The
 * slot goes on holding it: it is the diagram the autosave writes from here on.
 */
export function openFromSlot(): void {
  const slot = slotElsewhere()
  if (!slot) {
    notify(NO_LONGER_KEPT)
    return
  }
  const picturesUnder = slot.meta.withoutPictures ? slot.id : null
  reopen({ name: slot.name, text: slot.text, unsaved: slot.meta.dirty, picturesUnder, picturesIn: null, forget: () => undefined })
}

/** Puts a diagram the browser kept whole back on the stage and says so; one that cannot be read is set aside. */
function reopen(kept: KeptWhole): void {
  let parsed: ParsedDocument
  try {
    parsed = parseDocument(kept.text)
  } catch (error) {
    const named = `"${kept.name.slice(0, 60)}"`
    if (isNotADiagram(error)) {
      logRefusal(`the recent diagram ${named}`, error)
      // As at startup: a copy that cannot be opened is set aside, where File offers it as a download, rather
      // than left on the list to fail again each time (and to be "the previous diagram" for ever).
      const damaged = `${named} could not be reopened: the copy kept in this browser is damaged`
      const aside = setAsideUnread(kept.text)
      if (aside === 'aside') {
        kept.forget()
        notify(`${damaged}, so it was set aside. To get it as it is: ${SET_ASIDE_ROW}.`, 'error')
      } else if (aside === 'waiting') {
        // One copy can wait at a time, and the one that waits has not been downloaded: this one stays listed.
        notify(
          `${damaged}. Another copy that could not be opened is waiting already: get that one first ` +
            `(${SET_ASIDE_ROW}), then reopen ${named} to get this one the same way.`,
          'error',
        )
      } else {
        notify(`${damaged}.`, 'error')
      }
    } else {
      notify(`${named} could not be reopened. ${reason(error)}`, 'error')
    }
    return
  }
  // A copy this browser kept never reaches a linked stage: a tab linked to that very diagram in the workspace
  // lets go of it first, so that nothing but the workspace's own diagram is written into its file.
  leaveWorkspaceOf(parsed.doc.id)
  // Taken off the list first: it is about to be the open diagram, and the one it replaces takes a place there.
  kept.forget()
  // It comes back as it was put away: with unsaved changes if it had any, or if it needed repairs just now.
  const { kept: outgoing } = replaceDocument(parsed.doc, { unsaved: kept.unsaved || parsed.repairs > 0 })
  reportRepairs(parsed, `"${parsed.doc.name}"`)
  if (kept.picturesUnder !== null) restorePictures(parsed.doc.id, () => notify(PICTURES_MISSING, 'error'), kept.picturesUnder, kept.picturesIn)
  const note = keptNote(outgoing, 'The one you had open')
  const listed = listedAgainNote(parsed)
  // With the count of the findings it is a thing to read, as the message of an opening is.
  const message = `Reopened "${parsed.doc.name}".${repairNote(parsed.repairs, parsed.warnings)}${listed}${note && ` ${note}`}`
  notify(message, listed === '' ? 'success' : 'info', markAllOffered(parsed, listed, message))
}

/**
 * The diagram that was open before the last New, Open or example, and where this browser keeps it: the most
 * recent of the recent diagrams, or the browser's own drawing (its slot) when it left this tab's stage after
 * that one was put away (`slotElsewhere`). `unsaved`: it was kept with changes that were never saved to a file.
 * Null with neither.
 */
function previousDiagram(): { from: 'recent' | 'slot'; id: ID; unsaved: boolean } | null {
  const [latest] = listRecent()
  const slot = slotElsewhere()
  if (slot && (!latest || slot.leftAt > latest.keptAt)) return { from: 'slot', id: slot.id, unsaved: slot.meta.dirty }
  return latest ? { from: 'recent', id: latest.id, unsaved: latest.unsaved } : null
}

/**
 * Brings back the diagram that was open before the last New, Open or example (`previousDiagram`), as this
 * browser kept it. The two swap places, so doing it again goes back.
 */
export function reopenPrevious(): void {
  const previous = previousDiagram()
  if (previous === null) notify('There is no previous diagram to reopen.')
  else if (previous.from === 'slot') openFromSlot()
  else openRecent(previous.id)
}

/**
 * The place in the workspace of the diagram `reopenPrevious` would bring back, where the workspace holds that
 * diagram (the list of what was opened still names a place for its document) and the copy this browser kept has
 * no work of its own. Such a diagram is not brought back as a copy, which a chat would save as one more file:
 * it is opened as the workspace has it (`reopenPreviousDiagram` of ./recentList). Null for a diagram that lives
 * in this browser.
 */
export function previousInWorkspace(): string | null {
  const previous = previousDiagram()
  return previous === null || previous.unsaved ? null : placeInWorkspace(previous.id)
}

/** The place in the workspace that the list of what was opened names for the document `id`; null where it names none. */
export function placeInWorkspace(id: ID): string | null {
  return listOpened().find((entry) => entry.lives === 'workspace' && entry.id === id)?.place ?? null
}

/** Takes a diagram off the list of recent diagrams for good: the person's own decision. */
export function forgetRecent(id: ID): void {
  removeRecent(id)
}
