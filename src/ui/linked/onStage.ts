import { nameInMarksWhole } from '../../api/labelSaid'
import type { LinkAddress } from '../../model/linkAddress'
import { LINK_SAYS } from '../../model/linkedDiagram'
import { parseDocument } from '../../model/validate'
import type { ParsedDocument } from '../../model/validate'
import { notify, repairNote, reportRepairs } from '../../persistence/notify'
import type { Toast } from '../../store/uiStore'
import { replaceDocument } from '../../persistence/replace'
import type { LinkedCard } from '../../remote/linked'
import { whyNoTab } from '../docTabs/linked'
import { inNewTab } from '../docTabs/openTabs'
import { useDocTabs } from '../docTabs/store'
import { bringToFront, handIsBusy } from '../docTabs/swap'
import { isOwnDownload } from './downloaded'
import { idForCopy, metCopy, noteCopy, tabOfCopy } from './opened'
import { ANSWER_IS_NO_DIAGRAM, keptLine } from './words'

/**
 * A kept copy of a linked diagram comes onto the stage. The page reads the server's answer as it reads any
 * diagram from outside. The copy then opens in a tab of its own, or its tab comes to the front where the page
 * opened that same copy before and a tab still shows it.
 */

/**
 * What came of it: the copy is on the stage, or the one sentence that says why it is not. Not opened and
 * nothing to say: a shape came in hand, or a label began to be typed, while the server answered.
 */
export type Shown = { opened: boolean } | { says: string }

/**
 * The tab that shows the copy comes to the front, and the app says what it is. Where it is in front already,
 * the app says that the person is in it; a step that changed which copy is kept is said there too.
 */
async function goToTab(tab: string, line: string, tone: Toast['tone'], stepped: boolean): Promise<void> {
  const inFront = tab === useDocTabs.getState().strip.front
  if (!inFront) await bringToFront(tab)
  if (inFront && !stepped) notify(LINK_SAYS.here)
  else notify(line, tone)
}

/** Opens the copy in a new tab under `id`. The workspace keeps the copy, so it starts out with nothing to save. */
async function openInTab(parsed: ParsedDocument, id: string, line: string, tone: Toast['tone']): Promise<void> {
  const copy: ParsedDocument = { ...parsed, doc: { ...parsed.doc, id } }
  await inNewTab(() => {
    replaceDocument(copy.doc)
    reportRepairs(copy, nameInMarksWhole(copy.doc.name))
    notify(`${line}${repairNote(copy.repairs, copy.warnings)}`, tone)
  })
}

/**
 * Puts on the stage the kept copy that the server answered for the address a person pressed on. Never rejects.
 *
 * @param says what the app says once the copy stands, where that is not the line of a copy that was kept all along
 * @param first a sentence of the app that stands before that in the same line, and the tone that the line then has
 */
export async function showCopy(asked: LinkAddress, answer: { document: unknown; card: LinkedCard }, says?: string, first?: { says: string; tone: Toast['tone'] }): Promise<Shown> {
  let parsed: ParsedDocument
  try {
    // The server read it as a diagram already. The page reads it again, as everything that comes from outside.
    parsed = parseDocument(answer.document)
  } catch {
    return { says: ANSWER_IS_NO_DIAGRAM }
  }
  const met = metCopy(parsed.doc.name, answer.card, await isOwnDownload(asked.address, answer.card))
  noteCopy(asked.address, met)
  // The press was a while ago by now: nothing of the tabs happens under a hand that is busy since.
  if (handIsBusy()) return { opened: false }
  const ofCopy = says ?? keptLine(asked.host, met, Date.now())
  const line = first === undefined ? ofCopy : `${first.says} ${ofCopy}`
  const tone = first?.tone ?? 'success'
  const tab = tabOfCopy(asked.address, answer.card)
  if (tab !== undefined) {
    await goToTab(tab, line, tone, says !== undefined || first !== undefined)
    return { opened: true }
  }
  // A program may have taken the last tab since the press, and an opening would then take the tab in front.
  const full = whyNoTab()
  if (full !== undefined) return { says: full }
  await openInTab(parsed, idForCopy(asked, answer.card), line, tone)
  return { opened: true }
}
