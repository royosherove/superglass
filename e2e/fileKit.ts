import type { Page } from '@playwright/test'
import { viewAtRest } from './helpers.ts'

/**
 * For the browser tests of a file that is let go on the stage or opened by File, Open diagram: how the file is
 * handed to the page, and where a person then reads what came of it (the message and the tabs).
 */

/** Where a person reads a message: a pop-up in the classic UI, the right of the line at the top in the simple UI. */
export const SAID = { full: '.chrome-toast', lean: '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words' }

export const TAB = '.doc-tabs [role="tab"]'

/** A file as a test hands it to the page. */
export interface Carried {
  name: string
  text?: string
  /** The bytes of a picture, in base64. */
  picture?: string
  /** The type that the browser gives the file; none where it gives none. */
  type?: string
}

/** Lets files go on the stage, with Alt held where asked. */
export async function letGo(page: Page, files: Carried[], alt = false): Promise<void> {
  await page.evaluate(
    ([carriedFiles, altKey]) => {
      const carried = new DataTransfer()
      for (const file of carriedFiles) {
        const picture = file.picture === undefined ? undefined : Uint8Array.from(atob(file.picture), (letter) => letter.charCodeAt(0))
        carried.items.add(new File([picture ?? file.text ?? ''], file.name, { type: picture ? 'image/png' : (file.type ?? '') }))
      }
      const under = document.elementFromPoint(600, 380)!
      const event = (type: string) => new DragEvent(type, { bubbles: true, cancelable: true, clientX: 600, clientY: 380, dataTransfer: carried, altKey })
      under.dispatchEvent(event('dragenter'))
      under.dispatchEvent(event('dragover'))
      under.dispatchEvent(event('drop'))
    },
    [files, alt] as const,
  )
}

/** File, Open diagram by its keys, answered with a file of that name. */
export async function openByKeys(page: Page, file: string, text: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser')
  // A scripted browser closes a dialog by itself until the page has had the word to hand it over: the page answers the view's rest after it.
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles({ name: file, mimeType: '', buffer: Buffer.from(text) })
}

/** The tabs as a person reads them: each by its name, the one in front marked. */
export const tabs = (page: Page) => page.locator(TAB).evaluateAll((all) => all.map((tab) => `${tab.querySelector('.doc-tabs__label')?.textContent}${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}`))

/** The message of these words, where a person reads it. */
export const said = (page: Page, shell: keyof typeof SAID, words: string) => page.locator(SAID[shell]).filter({ hasText: words }).first()
