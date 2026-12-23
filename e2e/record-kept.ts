import type { APIRequestContext, Page } from '@playwright/test'
import { isHealthName } from '../src/api/wire.mjs'
import { CLOSE, DISCARD, PLAY, SAVE } from '../src/ui/record/recordWords.ts'

/*
 * What the cases of Record share once a take is kept at Stop: whether a server keeps takes for the page, what
 * the corner then reads, and the forgetting of what a case left in the folder.
 */

/** Whether the app's server answers behind the page: a development server and a build served as plain files have none. */
export async function serverIsBehind(request: APIRequestContext): Promise<boolean> {
  const health = await request.get('/api/health').catch(() => null)
  const body = (await health?.json().catch(() => null)) as { name?: string } | null
  return isHealthName(body?.name)
}

/**
 * What the corner of Record reads while a take is held after Stop. With the app's server behind the page the
 * take is kept a moment after Stop and Close comes after Discard: a case waits for these words.
 */
export async function heldAfterStop(request: APIRequestContext): Promise<string[]> {
  return (await serverIsBehind(request)) ? [PLAY, SAVE, DISCARD, CLOSE] : [PLAY, SAVE, DISCARD]
}

/** How the name of a drawing begins whose kept takes are their own case's to forget. */
export const KEPT_CASE = 'Kept case'

/** Every take that the folder lists, as the page of the app asks for them; none where no server keeps any. */
export const keptTakes = (page: Page): Promise<Array<{ take: string; name: string }>> =>
  page.evaluate(async () => {
    const listed = await fetch('/api/recordings/list', { method: 'POST' }).catch(() => null)
    const body = (listed?.ok ? await listed.json().catch(() => null) : null) as { takes?: Array<{ take: string; name: string }> } | null
    return body?.takes ?? []
  })

/**
 * Forgets the takes that a case left in the folder of the workspace, so that no run fills the folder for the
 * next: every take but those of a drawing named for a case of its own; or, with the name of such a drawing, its
 * takes alone, so that a case forgets what it kept and nothing of a case that runs beside it.
 */
export async function forgetKeptTakes(page: Page, own?: string): Promise<void> {
  const takes = await keptTakes(page).catch(() => [])
  const forgotten = takes.filter(({ name }) => (own === undefined ? !name.startsWith(KEPT_CASE) : name === own)).map(({ take }) => take)
  if (forgotten.length > 0) await page.evaluate((names) => Promise.all(names.map((take) => fetch(`/api/recordings/forget?take=${take}`, { method: 'POST' }).catch(() => null))).then(() => undefined), forgotten)
}
