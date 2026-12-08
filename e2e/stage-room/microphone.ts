import type { Page } from '@playwright/test'
import { madeMicrophone, openOnWorkspaceDiagram, standInServer, turnOn } from '../voice/standIn.ts'

/*
 * THE MICROPHONE OF A CELL: the stand-in of e2e/voice/standIn.ts, never a real one. Every build has the voice
 * now, so no row that asks for the microphone stands aside: a build without it is red.
 */

/** Before the page loads: the stand-in's server and its made microphone. */
export async function microphoneLaid(page: Page): Promise<void> {
  await standInServer(page)
  await madeMicrophone(page)
}

/** The stand-in's workspace diagram in a window of this size, the page opened anew: answers that page's errors. */
export const microphoneWorkspace = (page: Page, size: { width: number; height: number }): Promise<string[]> => openOnWorkspaceDiagram(page, size)

/** Turns the microphone on. In the view "Phases" the workspace's drawing has no phases and offers to make them: with them made the phases' bar is at its tallest. */
export async function microphoneOn(page: Page, inPhases: boolean): Promise<void> {
  const make = page.getByRole('button', { name: 'Add phases to this drawing' })
  if (inPhases && (await make.count()) > 0) await make.click()
  await turnOn(page)
}
