import { isHealthName } from '../api/wire.mjs'
import type { ServerAnswer } from './agent'
import { bodyUpTo } from './boundedBody'

/**
 * The question that a page asks the server behind it, `GET /api/health`: whether a Superglass server is there, and
 * which folder its workspace is. Every part of the app that wants to know reads the answer from here, and a page
 * whose server answers asks once as it starts however many parts want to know.
 */

/** What an answer says: who answered, or who ended the wait where no Superglass server did, and the workspace's folder where the answer names one. */
export interface Health {
  answer: ServerAnswer
  folder: string | null
  /** The version of the server that runs. */
  version?: string
  /** The version that the app's files are of by now, only where the server that runs was started as another one. */
  filesVersion?: string
}

/**
 * How long the question is waited for. Who ended the wait decides the answer, not how long it took: so the time only
 * has to be longer than a computer takes to refuse a connection (two seconds on some).
 */
const WAIT_MS = 4000

/** The most bytes of an answer that are read: a health is a few hundred, with a folder of any length that a system gives. */
export const HEALTH_MOST_BYTES = 64 * 1024

/** What an answer says. One with nothing to read piece by piece is read by the browser's own way, which has nothing to go on for either. */
const bodyOf = async (response: Response): Promise<unknown> => (response.body ? (JSON.parse((await bodyUpTo(response, HEALTH_MOST_BYTES)) ?? 'null') as unknown) : response.json())

/** Sends the question once, by the fetch it is handed. Never rejects, and stays out of the console. */
export async function askHealth(doFetch: typeof fetch): Promise<Health> {
  const giveUp = new AbortController()
  const timer = setTimeout(() => giveUp.abort(), WAIT_MS)
  // Where the page stopped waiting nobody knows; where the question ended by itself no server is there (one that is not running refuses).
  const none = (): ServerAnswer => (giveUp.signal.aborted ? 'no-answer' : 'not-there')
  try {
    const response = await doFetch('/api/health', { signal: giveUp.signal, cache: 'no-store' })
    const body = response.ok ? await bodyOf(response) : null
    if (typeof body !== 'object' || body === null) return { answer: none(), folder: null }
    const { name, workspace, version, filesVersion } = body as { name?: unknown; workspace?: unknown; version?: unknown; filesVersion?: unknown }
    return { answer: isHealthName(name) ? 'there' : none(), folder: typeof workspace === 'string' && workspace !== '' ? workspace : null, ...(typeof version === 'string' ? { version } : {}), ...(typeof filesVersion === 'string' ? { filesVersion } : {}) }
  } catch {
    return { answer: none(), folder: null }
  } finally {
    clearTimeout(timer)
  }
}

/** The yes that the page has of its server; a no is kept for nobody, so a server that is started later is found. */
let yes: Health | null = null
/** The question that is on its way, awaited by every part that asks meanwhile. */
let underWay: Promise<Health> | null = null
/** The workspace's folder, as a Superglass server named it last. */
let folder: string | null = null
/** Whether the folder was asked for before on this page. */
let folderAsked = false

/**
 * The page's own question. A question that is on its way is the answer of everyone who asks meanwhile, and a yes
 * is the answer of the page from then on: a part that asks as the page starts reads it and sends nothing.
 * `again`: a later ask (a press that looks again, a look of the chat, a line that is back, a diagram opened later)
 * sends the question anew, and its answer is then the page's.
 */
export function pageHealth(again = false): Promise<Health> {
  if (underWay) return underWay
  if (yes && !again) return Promise.resolve(yes)
  const asking: Promise<Health> = askHealth(fetch).then((heard) => {
    // A page that has begun anew meanwhile keeps nothing of an answer to the one before.
    if (underWay !== asking) return heard
    underWay = null
    yes = heard.answer === 'there' ? heard : null
    if (yes?.folder) folder = yes.folder
    return heard
  })
  underWay = asking
  return asking
}

/**
 * The workspace's folder as a Superglass server named it last, or null where none has named one: what another
 * program answers names none. A later answer of `pageHealth` that names another folder moves it. The first ask of a
 * page is one of its start; a folder that was named is not asked for again from here, and until one is, each later
 * ask sends the question anew. Never rejects.
 */
export async function pageFolder(): Promise<string | null> {
  if (folder !== null) return folder
  const again = folderAsked
  folderAsked = true
  const heard = await pageHealth(again)
  return heard.answer === 'there' ? heard.folder : null
}

/** The folder that the page goes by now: the one a Superglass server named last, or null where none has named one. It asks nobody. */
export function folderNow(): string | null {
  return folder
}

/** Forgets what the page knows of its server: the next ask is the first of a page (for tests). */
export function forgetServer(): void {
  yes = null
  underWay = null
  folder = null
  folderAsked = false
}
