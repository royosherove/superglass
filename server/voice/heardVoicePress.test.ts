import { describe, expect, it, vi } from 'vitest'
import { variableWritten } from '../../src/api/variables.mjs'
import { HEARD_SENTENCE } from '../../src/ui/settings/agentVoiceWords'
import { serviceDoor } from '../../src/ui/voice/serviceDoor'
import { HEAR_URL } from './hear/program'
import { countingListener } from './testing/countingListener'
import { startStandInCartesia } from './testing/standInCartesia'
import { startStandInElevenLabs } from './testing/standInElevenLabs'
import { OWN_LIST, ownLine, service } from './testing/voiceServer'

/*
 * "Hear it" of Settings for a voice of a speech service, through the whole server: what one press, a stop and
 * a press again send to the two services and to the Whisper program. Counted at stand-ins on this computer;
 * the keys are made up.
 */

type Service = 'elevenlabs' | 'cartesia'

/** Two keys that no service ever gave, one for each service: plainly made up. */
const FIRST_KEY = 'made-up-key-of-no-service-0091'
const SECOND_KEY = 'made-up-key-of-no-service-0092'

/** A stand-in for each service and a listener where the Whisper program would stand, and the environment that hands them to a server. */
async function standIns() {
  const [first, second, whisper] = [await startStandInElevenLabs(FIRST_KEY), await startStandInCartesia(SECOND_KEY), await countingListener()]
  const env = {
    [HEAR_URL]: `${whisper.url}/inference`,
    [variableWritten('ELEVENLABS_API_KEY')]: FIRST_KEY,
    [variableWritten('ELEVENLABS_URL')]: first.url,
    [variableWritten('CARTESIA_API_KEY')]: SECOND_KEY,
    [variableWritten('CARTESIA_URL')]: second.url,
  }
  const of = { elevenlabs: first, cartesia: second }
  return { env, of, received: () => [first.asked.length, second.asked.length, whisper.asked()] }
}

/** The door of the app's page, asking this server as a browser would for the page; the browser keeps this voice for every service. */
function doorOf(url: string, kept: string | null = null) {
  const asks = (path: string, init?: RequestInit): Promise<Response> => fetch(url + path, { ...init, headers: { ...(init?.headers as Record<string, string> | undefined), ...(init?.method === 'POST' ? ownLine(url) : OWN_LIST) } })
  return serviceDoor({ fetch: asks, sounder: { ready: () => {}, play: (_sound, tell) => tell('ended'), silence: () => {} }, kept: () => kept })
}

/** The second voice of the one page that the service lists, as Settings lists it. */
async function secondVoice(url: string, provider: Service): Promise<string> {
  const page = await doorOf(url).voicesPage(provider)
  if (typeof page === 'string') throw new Error(page)
  return page.voices[1].id
}

/** One press of "Hear it" for this voice: what speaks, what its line told so far, and whether the server answered that it was asked too often. */
function hearIt(url: string, provider: Service, voice: string) {
  const heard = doorOf(url).heard(provider, voice)
  if (heard === 'failed') throw new Error('the id of a listed voice was refused')
  const told: string[] = []
  heard.speaker.speak(HEARD_SENTENCE, (news) => told.push(news))
  return { told, stop: () => heard.speaker.silence(), often: heard.often }
}

const PAIRS: [Service, number][] = [
  ['elevenlabs', 0],
  ['cartesia', 1],
]
const only = (at: number, count: number): number[] => [0, 0, 0].map((none, where) => (where === at ? count : none))

describe('"Hear it" for the second voice of the list of a speech service of a server that was handed two', () => {
  it.each(PAIRS)('is one request at that service, to the byte the request of a line with that voice and that sentence, and nothing at the other service or the Whisper program: %s', async (provider, at) => {
    const { env, of, received } = await standIns()
    const url = await service(env)
    const voice = await secondVoice(url, provider)
    const before = received()
    const { told } = hearIt(url, provider, voice)
    await vi.waitFor(() => expect(told).toEqual(['began', 'ended']), { timeout: 20_000 })
    expect(received().map((count, where) => count - before[where])).toEqual(only(at, 1))
    // The same sentence as a line of the command of the service, with that voice kept: one request more, the same to the byte.
    const asLine = await doorOf(url, voice).speaker(provider)
    if (typeof asLine === 'string') throw new Error(asLine)
    const line: string[] = []
    asLine.speak(HEARD_SENTENCE, (news) => line.push(news))
    await vi.waitFor(() => expect(line).toEqual(['began', 'ended']), { timeout: 20_000 })
    const [heard, read] = of[provider].asked.slice(-2).map(({ method, path, body }) => ({ method, path, body }))
    expect(heard).toEqual(read)
    expect([heard.method, `${heard.path} ${heard.body}`.includes(voice), heard.body.includes(JSON.stringify(HEARD_SENTENCE).slice(1, -1))]).toEqual(['POST', true, true])
    expect(received().map((count, where) => count - before[where])).toEqual(only(at, 2))
  })

  it.each(PAIRS)('stopped and pressed again is two requests at that service, and the second is heard: the server does not answer that it was asked too often: %s', async (provider, at) => {
    const { env, of, received } = await standIns()
    const url = await service(env)
    const voice = await secondVoice(url, provider)
    const before = received()
    of[provider].next({ silent: true })
    const first = hearIt(url, provider, voice)
    await vi.waitFor(() => expect(of[provider].held()).toBe(1), { timeout: 20_000 })
    first.stop()
    const second = hearIt(url, provider, voice)
    await vi.waitFor(() => expect(second.told).toHaveLength(2), { timeout: 20_000 })
    expect([first.told, second.told, second.often()]).toEqual([['began'], ['began', 'ended'], false])
    expect(received().map((count, where) => count - before[where])).toEqual(only(at, 2))
  })
})
