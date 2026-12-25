import { describe, expect, it, vi } from 'vitest'
import { variableWritten } from '../../src/api/variables.mjs'
import { serviceDoor } from '../../src/ui/voice/serviceDoor'
import { createServicesHanded } from '../../src/ui/voice/servicesHanded'
import { HEAR_URL } from './hear/program'
import { countingListener } from './testing/countingListener'
import { startStandInCartesia } from './testing/standInCartesia'
import { startStandInElevenLabs } from './testing/standInElevenLabs'
import { OWN_LIST, ownLine, service } from './testing/voiceServer'

/*
 * A voice that a person chose for a speech service, through the whole server: what a press of the row of the
 * service, the listing of its voices in Settings and a page that only loads each send to the two services and
 * to the Whisper program. Counted at stand-ins on this computer; the keys are made up, and the choice is a
 * function of this file, as a page hands its door what the browser keeps.
 */

type Service = 'elevenlabs' | 'cartesia'

/** Two keys that no service ever gave, one for each service: plainly made up. */
const FIRST_KEY = 'made-up-key-of-no-service-0071'
const SECOND_KEY = 'made-up-key-of-no-service-0072'
const LINE = 'Add a gate after the builder.'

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

/** The code of the app's page, asking this server as a browser would for the page, with the choice that this browser keeps. */
function pageOf(url: string, chosen: Partial<Record<Service, string>> = {}) {
  const asks = (path: string, init?: RequestInit): Promise<Response> => fetch(url + path, { ...init, headers: { ...(init?.headers as Record<string, string> | undefined), ...(init?.method === 'POST' ? ownLine(url) : OWN_LIST) } })
  const handed = createServicesHanded({ mayAskServer: () => true, serverIsThere: async () => true, fetch: asks })
  const door = serviceDoor({ fetch: asks, sounder: { ready: () => {}, play: (_sound, tell) => tell('ended'), silence: () => {} }, kept: (provider) => chosen[provider] ?? null })
  /** One press of the row of a service, until its line is over: what the line told. */
  const press = async (provider: Service): Promise<string[]> => {
    const speaker = await door.speaker(provider)
    if (typeof speaker === 'string') throw new Error(speaker)
    const told: string[] = []
    speaker.speak(LINE, (news) => told.push(news))
    await vi.waitFor(() => expect(told.length).toBe(2), { timeout: 20_000 })
    return told
  }
  return { handed, door, press, chosen }
}

/** The second voice of the one page that the service lists, as Settings lists it. */
async function secondVoice(door: ReturnType<typeof pageOf>['door'], provider: Service): Promise<string> {
  const page = await door.voicesPage(provider)
  if (typeof page === 'string') throw new Error(page)
  return page.voices[1].id
}

describe('a voice chosen for a speech service of a server that was handed two', () => {
  it.each<[Service, number]>([
    ['elevenlabs', 0],
    ['cartesia', 1],
  ])('is listed by one page that asks the service of the row alone, with no text: %s', async (provider, at) => {
    const { env, of, received } = await standIns()
    const { door } = pageOf(await service(env))
    const page = await door.voicesPage(provider)
    if (typeof page === 'string') throw new Error(page)
    expect(page.voices.length).toBeGreaterThan(1)
    expect(received().map((count, where) => (where === at ? count > 0 : count))).toEqual([0, 0, 0].map((none, where) => (where === at ? true : none)))
    expect(of[provider].asked.filter((asked) => asked.method !== 'GET' || asked.body !== '' || asked.path.includes(encodeURIComponent(LINE)))).toEqual([])
  })

  it.each<[Service, number]>([
    ['elevenlabs', 0],
    ['cartesia', 1],
  ])('reaches its service at a press with one request, the line with that voice, and the other service and the Whisper program with nothing: %s', async (provider, at) => {
    const { env, of, received } = await standIns()
    const url = await service(env)
    const voice = await secondVoice(pageOf(url).door, provider)
    const before = received()
    const { handed, press } = pageOf(url, { [provider]: voice })
    await handed.read()
    expect(await press(provider)).toEqual(['began', 'ended'])
    expect(received().map((count, where) => count - before[where])).toEqual([0, 0, 0].map((none, where) => (where === at ? 1 : none)))
    const line = of[provider].asked.at(-1)!
    expect([line.method, `${line.path} ${line.body}`.includes(voice), line.body.includes(LINE)]).toEqual(['POST', true, true])
  })

  it('is sent to its own service alone: the row of the other service asks its own page and reads with its own first voice', async () => {
    const { env, of, received } = await standIns()
    const url = await service(env)
    const voice = await secondVoice(pageOf(url).door, 'elevenlabs')
    const before = received()
    const { press } = pageOf(url, { elevenlabs: voice })
    expect(await press('cartesia')).toEqual(['began', 'ended'])
    expect(received()[0] - before[0]).toBe(0)
    expect(of.cartesia.asked.some((asked) => `${asked.path} ${asked.body}`.includes(voice))).toBe(false)
  })

  it('sends nothing before a press: not as a page with a choice loads, not as a second loads, and not when the server is started again', async () => {
    const { env, received } = await standIns()
    const chosen = { elevenlabs: 'made_voice_of_no_service_1', cartesia: 'made_voice_of_no_service_2' }
    const [first, second] = [pageOf(await service(env), chosen), pageOf(await service(env), chosen)]
    await first.handed.read()
    await second.handed.read()
    await first.handed.read()
    const again = pageOf(await service(env), chosen)
    await again.handed.read()
    expect([first, second, again].map((page) => [page.handed.store.getState().listed, page.door.voiceGone()])).toEqual(Array.from({ length: 3 }, () => [true, null]))
    expect(received()).toEqual([0, 0, 0])
  })

  it.each<[Service, number]>([
    ['elevenlabs', 0],
    ['cartesia', 1],
  ])('that the service does not have is one request that fails: the door names the service, and nothing follows by itself: %s', async (provider, at) => {
    const { env, received } = await standIns()
    const { door, press, chosen } = pageOf(await service(env), { [provider]: 'made_voice_of_no_service_3' })
    expect(await press(provider)).toEqual(['began', 'failed'])
    expect([door.voiceGone()?.id, chosen[provider]]).toEqual([provider, 'made_voice_of_no_service_3'])
    expect(received()).toEqual([0, 0, 0].map((none, where) => (where === at ? 1 : none)))
  })
})
