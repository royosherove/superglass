import { headersSaying } from '../../api/wire.mjs'
import type { HearingAbout } from '../../voice/about'
import type { Heard, HearingServer } from '../../voice/throughServer'

/**
 * The app's own server as hearing reaches it (server/voice): same origin, so no other program's address stands
 * anywhere in the page. A name goes with each stretch: the server takes one at a time under a name, so talking
 * and "Try it", which may hear the same sentence, each hand theirs over under their own.
 */

const PAGE = Math.random().toString(36).slice(2, 10)

/** The hands of this page that ask the server for speech: talking, "Try it", and a line that is read aloud. */
type Hand = 'voice' | 'trial' | 'aloud'

/** What a request of one hand of this page says of who asks. */
export const sayingHand = (hand: Hand): Record<string, string> => headersSaying({ client: `${hand}-${PAGE}` })

/** What this server says of hearing, or null where no server says anything. */
export async function aboutHearing(): Promise<HearingAbout | null> {
  try {
    const response = await fetch('/api/voice', { cache: 'no-store' })
    if (!response.ok) return null
    return ((await response.json()) as { hear?: HearingAbout }).hear ?? null
  } catch {
    return null
  }
}

async function hear(wav: Uint8Array, hand: Hand): Promise<Heard> {
  let response: Response
  try {
    response = await fetch('/api/voice/hear', { method: 'POST', headers: { 'Content-Type': 'audio/wav', ...sayingHand(hand) }, body: new Blob([new Uint8Array(wav)]) })
  } catch {
    return 'nothing-answers'
  }
  if (response.status === 503) return 'nothing-answers'
  const answer = (await response.json().catch(() => null)) as { text?: unknown; wait?: unknown } | null
  if (response.ok && typeof answer?.text === 'string') return { text: answer.text }
  return response.status === 429 && typeof answer?.wait === 'number' ? { wait: answer.wait } : 'refused'
}

/** The server for one hand of this page: `voice` for talking, `trial` for "Try it". */
export function hearingServer(hand: 'voice' | 'trial'): HearingServer {
  return {
    answers: async () => (await aboutHearing())?.answers === true,
    hear: (wav) => hear(wav, hand),
  }
}
