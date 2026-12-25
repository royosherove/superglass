import type { Page } from '@playwright/test'

/**
 * Stand-ins for a case that has an answer read by a speech service: the routes of the app's server that say
 * which services it was handed, list the services and their voices and take a line, answered here and never
 * by a service, and a sound of the page that makes no sound. A line is held without an answer until the page
 * ends its request, so the case decides when it is over.
 */

/** A line as the route was sent it: the keys of its body, sorted, and what they hold. */
export interface LineAsked {
  keys: string[]
  provider: unknown
  voice: unknown
  text: string
}

export interface MadeService {
  /** How often the page asked which services the server was handed. */
  told: number
  /** How often the list of the services was asked, and how often a page of voices. */
  lists: number
  pages: number
  /** The service of each page of voices that was asked, in the order they were asked. */
  pagesOf: string[]
  lines: LineAsked[]
  /** The requests of a line that the page ended before an answer came. */
  ended: number
}

export const MADE_PROVIDER = 'elevenlabs'
export const MADE_VOICES = ['made_voice_one', 'made_voice_two']

/**
 * Answers the routes of the speech service as a server that was handed these services; laid after the stand-in
 * of the server, so these routes are asked first. `has`: the services that it still has at a press, where a
 * case has it lose one after the page loaded: a page of voices of any other service is answered 404.
 */
export async function madeService(page: Page, handed: string[] = [MADE_PROVIDER], has: string[] = handed): Promise<MadeService> {
  const service: MadeService = { told: 0, lists: 0, pages: 0, pagesOf: [], lines: [], ended: 0 }
  await page.route(
    (url) => url.pathname === '/api/voice' && url.searchParams.get('only') === 'speech',
    (route) => {
      service.told++
      return route.fulfill({ json: { speech: handed } })
    },
  )
  await page.route(
    (url) => url.pathname === '/api/voice/voices',
    (route) => {
      if (new URL(route.request().url()).searchParams.get('provider') === null) {
        service.lists++
        return route.fulfill({ json: { providers: [{ id: MADE_PROVIDER, name: 'ElevenLabs', keeps: 'A made-up service keeps nothing.', ready: true }] } })
      }
      const provider = new URL(route.request().url()).searchParams.get('provider') ?? ''
      service.pages++
      service.pagesOf.push(provider)
      if (!has.includes(provider)) return route.fulfill({ status: 404, json: { error: 'This server has no such speech service.' } })
      return route.fulfill({ json: { voices: MADE_VOICES.map((id) => ({ id, name: id, language: 'en' })) } })
    },
  )
  // A line gets no answer: it is on its way until the page ends its request.
  await page.route(
    (url) => url.pathname === '/api/voice/aloud',
    (route) => {
      const body = route.request().postDataJSON() as Record<string, unknown>
      service.lines.push({ keys: Object.keys(body).sort(), provider: body.provider, voice: body.voice, text: String(body.text) })
    },
  )
  page.on('requestfailed', (request) => {
    if (new URL(request.url()).pathname === '/api/voice/aloud') service.ended++
  })
  return service
}

interface WithSound {
  __soundMade: { contexts: number; started: number }
  AudioContext: unknown
}

/** The sound of the page is a stand-in that makes none: it notes each context that is made and each sound that is started. Laid before the page loads. */
export async function madeSound(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const noted = { contexts: 0, started: 0 }
    class MadeContext {
      state = 'running'
      destination = {}
      constructor() {
        noted.contexts++
      }
      resume(): Promise<void> {
        return Promise.resolve()
      }
      decodeAudioData(): Promise<object> {
        return Promise.resolve({})
      }
      createBufferSource(): object {
        return { buffer: null, onended: null, connect() {}, disconnect() {}, start: () => void noted.started++, stop() {} }
      }
    }
    Object.assign(window, { AudioContext: MadeContext, __soundMade: noted })
  })
}

/** THE GUARD OF A CASE THAT HAS A LINE FETCHED: the case stops here unless the sound of the page is the stand-in's own. */
export async function noRealSound(page: Page): Promise<void> {
  const standsIn = await page.evaluate(() => (window as unknown as WithSound).__soundMade !== undefined && new (window as unknown as { AudioContext: new () => { state: string } }).AudioContext().constructor.name === 'MadeContext')
  if (!standsIn) throw new Error('STOP: the sound of the page is not the stand-in: no case goes on.')
}
