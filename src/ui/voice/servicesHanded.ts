import { create } from 'zustand'
import { boundedBody } from '../../voice/aloud/fetchedVoice'
import { ASKED } from './serviceDoor'
import { SPEECH_SERVICES } from './words'
import type { SpeechServiceId } from './words'

/**
 * Which speech services the server of this page was handed, as the server itself said it
 * (`GET /api/voice?only=speech`). The server answers from what it was started with and asks no service and no
 * program for it, so a reading sends nothing to a speech service. A reading is made only where the page may
 * ask a server and one is there; whoever holds this calls `read` (the page: each time its line to its server
 * comes up), and no module asks when it is loaded. Of an answer only the ids of the services that the app
 * knows are kept, each once, and that it held a list at all. Until an answer is in, and where none comes, the
 * page was told of no service.
 */

const HANDED = '/api/voice?only=speech'

export interface ServicesHandedDeps {
  /** May this page ask for a server without being asked to (a page of plain files may not). */
  mayAskServer: () => boolean
  /** The quiet question whether a Superglass server is there. `again`: asked anew, where the first question of a page reads what the page knows. */
  serverIsThere: (again: boolean) => Promise<boolean>
  fetch: (path: string, init: RequestInit) => Promise<Response>
}

/** The list that an answer holds under `speech`; null where it holds none there. */
function listSaid(answer: unknown): unknown[] | null {
  const said = typeof answer === 'object' && answer !== null && Object.hasOwn(answer, 'speech') ? (answer as { speech: unknown }).speech : null
  return Array.isArray(said) ? said : null
}

/** The ids of the services of the app that an answer names under `speech`, in the order of the app; none where it holds no list there. */
export function idsSaid(answer: unknown): SpeechServiceId[] {
  const said = listSaid(answer)
  return said === null ? [] : SPEECH_SERVICES.map((service) => service.id).filter((id) => said.includes(id))
}

/** What the server answered, read under the bound of bytes of a sound; null where it refused, sent the page elsewhere, or answered what cannot be read. */
async function answered(fetch: ServicesHandedDeps['fetch']): Promise<unknown> {
  try {
    const answer = await fetch(HANDED, ASKED)
    if (!answer.ok) {
      void answer.body?.cancel()
      return null
    }
    const bytes = await boundedBody(answer)
    return bytes === null ? null : JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return null
  }
}

export function createServicesHanded(deps: ServicesHandedDeps) {
  /** `listed`: an answer with a list is in, also an empty one. It is false before any answer, and where the last reading brought none. */
  const store = create<{ ids: readonly SpeechServiceId[]; listed: boolean }>()(() => ({ ids: [], listed: false }))
  let reading: Promise<void> | null = null
  let readBefore = false

  /** One reading; a call while one is under way gets that one. The first reads what the page knows of its server, a later one asks anew whether it is there. */
  const read = (): Promise<void> => {
    reading ??= (async () => {
      const again = readBefore
      readBefore = true
      const there = deps.mayAskServer() && (await deps.serverIsThere(again))
      const answer = there ? await answered(deps.fetch) : null
      store.setState({ ids: idsSaid(answer), listed: listSaid(answer) !== null })
    })().finally(() => {
      reading = null
    })
    return reading
  }

  return { store, read, told: (id: SpeechServiceId): boolean => store.getState().ids.includes(id) }
}
