import { currentDoc, toast } from '../../commands/context'
import { downloadBlob, safeFileName } from '../../export/download'
import { openScenario } from '../../factory'
import { caseText } from '../../factory/case'
import type { CasePage } from '../../factory/case'
import { backgroundOf } from '../../model/backgroundOf'
import type { ArchDocument } from '../../model/types'
import { copyText } from '../agent/copy'
import { caseOf, ranFor } from './make'
import { COPIED, savedSays } from './words'

/** `<drawing> - business case.pdf`: the name the page is saved under. */
export function caseFileName(drawing: string): string {
  return `${safeFileName(drawing)} - business case.pdf`
}

/** Saves a page as one PDF page, made in the window, and says what was saved. */
export async function savePage(doc: ArchDocument, page: CasePage): Promise<void> {
  const file = caseFileName(doc.name)
  const { buildCasePdf } = await import('../../export/case/pdf')
  downloadBlob(await buildCasePdf(page, backgroundOf(doc)), file)
  toast(savedSays(file), 'success')
}

/** ONE PRESS: the page of the drawing in hand and the scenario in hand, saved; where there is no page, the sentence that says why. */
export async function saveCase(): Promise<void> {
  const doc = currentDoc()
  const made = new Date().toISOString()
  const answer = caseOf(doc, ranFor(doc, openScenario()), made)
  if ('missing' in answer) toast(answer.missing, 'error')
  else await savePage(doc, answer.page)
}

/** Puts the page's plain lines on the clipboard. */
export async function copyPage(page: CasePage): Promise<void> {
  if (await copyText(caseText(page).join('\n'))) toast(COPIED, 'success')
}
