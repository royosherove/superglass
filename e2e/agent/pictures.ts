import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { viewAtRest } from '../helpers.ts'
import { madeMicrophone, openOnWorkspaceDiagram, standInServer } from '../voice/standIn.ts'
import type { StandIn, StandInMore } from '../voice/standIn.ts'

/*
 * What the browser files of the agent's chat share (e2e/agent-pictures.spec.ts: a picture pasted into the chat;
 * e2e/agent-keyboard.spec.ts: who holds the keyboard in the chat): the page opened on the stand-in's server, a
 * paste MADE in the page, a message sent, and the selectors and sentences both read.
 *
 * HOW A PICTURE IS PASTED HERE: a canvas of 320 x 200 with one corner left see-through becomes a PNG file in a
 * DataTransfer, and a ClipboardEvent is dispatched where the paste is to land. It needs no permission and no
 * clipboard of the machine, and the app's own door draws the picture in the real browser. A made event types
 * nothing (a browser acts on its own events alone).
 */

export const BOX = '[data-agent-message]'
/** A thumbnail above the box, and the one sentence that may stand under the thumbnails. */
export const WAITING = '.agent__pictures-show'
export const SAID = '.agent__pictures-said .k-status__text'
// The chat's sentences, to the letter. src/ui/agent/words.ts holds them (the last is the Explain dialog's, src/ui/explain/words.ts);
// a module of the page cannot be read from a browser case, whose imports must name each file's ending.
export const SAY_WHAT_TO_DO = 'Say what the agent should do with the picture.'
export const ONE_MORE_NOT_ADDED = 'A message takes 3 pictures: 1 more was not added.'

/** The example in the workspace on a server that takes pictures, unless `more` says another; the made microphone is in place before the page loads, as the helper's guard wants. */
export async function open(page: Page, more: StandInMore = { list: { pictures: true } }): Promise<{ server: StandIn; errors: string[] }> {
  await madeMicrophone(page)
  const server = await standInServer(page, more)
  const errors = await openOnWorkspaceDiagram(page)
  await viewAtRest(page)
  return { server, errors }
}

export interface Carried {
  /** Words beside what is pasted, as `text/plain`. */
  words?: string
  /** A file in the picture's place: of this text, or of these bytes. */
  file?: { name: string; type: string; text?: string; bytes?: number[] }
  /** No file at all. */
  nothing?: boolean
}

/** Where a made paste lands: in the message box, on the stage (the keyboard taken from wherever it is), or wherever the keyboard is now. */
export type PasteAt = 'box' | 'stage' | 'keyboard'

/**
 * A paste made in the page (see the head of this file) and handed to the message box, to the stage, where the
 * drawing hears it, or to whatever holds the keyboard. Answers whether the page prevented it.
 */
export const paste = (page: Page, carried: Carried = {}, at: PasteAt = 'box'): Promise<boolean> =>
  page.locator(BOX).evaluate(async (box: HTMLElement, [carried, at]: [Carried, PasteAt]) => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 200
    const pen = canvas.getContext('2d')!
    // Filled and marked as e2e/custom-shapes-drop.spec.ts draws a picture, and one corner of it see-through.
    pen.fillStyle = '#1c7ed6'
    pen.fillRect(0, 0, canvas.width, canvas.height)
    pen.fillStyle = '#f08c00'
    pen.beginPath()
    pen.arc(canvas.width / 2, canvas.height / 2, Math.min(canvas.width, canvas.height) * 0.4, 0, 7)
    pen.fill()
    pen.clearRect(0, 0, 40, 40)
    const png = await new Promise<Blob>((done) => canvas.toBlob((blob) => done(blob!), 'image/png'))
    const data = new DataTransfer()
    const inPlace = carried.file ? new File([carried.file.bytes ? new Uint8Array(carried.file.bytes) : (carried.file.text ?? '')], carried.file.name, { type: carried.file.type }) : null
    if (!carried.nothing) data.items.add(inPlace ?? new File([png], 'image.png', { type: 'image/png' }))
    if (carried.words !== undefined) data.setData('text/plain', carried.words)
    if (at === 'stage') (document.activeElement as HTMLElement | null)?.blur()
    if (at === 'box') box.focus()
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data })
    ;(document.activeElement ?? document.body).dispatchEvent(event)
    return event.defaultPrevented
  }, [carried, at] as [Carried, PasteAt])

/** Sends what the box holds with words typed into it, and waits until the stand-in's server has the message. */
export async function send(page: Page, server: StandIn, words: string): Promise<Record<string, unknown>> {
  const before = server.turns.length
  await page.locator(BOX).focus()
  await page.keyboard.type(words)
  await page.keyboard.press('Enter')
  await expect.poll(() => server.turns.length).toBe(before + 1)
  return server.turns[before]
}
