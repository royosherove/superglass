import { describe, expect, it, vi } from 'vitest'
import { variableWritten } from '../../src/api/variables.mjs'
import { serviceDoor } from '../../src/ui/voice/serviceDoor'
import { createServicesHanded } from '../../src/ui/voice/servicesHanded'
import { HEAR_URL } from './hear/program'
import { countingListener } from './testing/countingListener'
import { startStandInCartesia } from './testing/standInCartesia'
import { startStandInElevenLabs } from './testing/standInElevenLabs'
import { OWN_LIST, ownLine, service } from './testing/voiceServer'

/** Two keys that no service ever gave, one for each service: plainly made up. */
const FIRST_KEY = 'made-up-key-of-no-service-0061'
const SECOND_KEY = 'made-up-key-of-no-service-0062'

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
  return { env, received: () => [first.asked.length, second.asked.length, whisper.asked()], lines: () => [first, second].map((one) => one.asked.filter((asked) => asked.method === 'POST').length) }
}

/** The code of the app's page, asking this server as a browser would for the page: what it reads as it loads, and its door of a press. */
function pageOf(url: string) {
  // A browser writes where a request of the app's own page comes from: its origin on a line, its site on a list.
  const asks = (path: string, init?: RequestInit): Promise<Response> => fetch(url + path, { ...init, headers: { ...(init?.headers as Record<string, string> | undefined), ...(init?.method === 'POST' ? ownLine(url) : OWN_LIST) } })
  const handed = createServicesHanded({ mayAskServer: () => true, serverIsThere: async () => true, fetch: asks })
  const door = serviceDoor({ fetch: asks, sounder: { ready: () => {}, play: (_sound, tell) => tell('ended'), silence: () => {} } })
  return { handed, door }
}

describe('a speech service of a server that was handed two', () => {
  it('is sent nothing before a press: not as a page loads, not as a second page loads, and not when the server is started again', async () => {
    const { env, received } = await standIns()
    const [first, second] = [pageOf(await service(env)), pageOf(await service(env))]
    await first.handed.read()
    await second.handed.read()
    await first.handed.read()
    const again = pageOf(await service(env))
    await again.handed.read()
    expect([first, second, again].map((page) => page.handed.store.getState().ids)).toEqual(Array.from({ length: 3 }, () => ['elevenlabs', 'cartesia']))
    expect(received()).toEqual([0, 0, 0])
  })

  it('is asked by the press of its own row alone: whether it answers, one page of its voices and the line, and the other service and the Whisper program nothing', async () => {
    const { env, received, lines } = await standIns()
    const { handed, door } = pageOf(await service(env))
    await handed.read()
    const press = async (provider: 'elevenlabs' | 'cartesia'): Promise<void> => {
      const speaker = await door.speaker(provider)
      if (typeof speaker === 'string') throw new Error(speaker)
      const told: string[] = []
      speaker.speak('Add a gate after the builder.', (news) => told.push(news))
      await vi.waitFor(() => expect(told).toEqual(['began', 'ended']), { timeout: 20_000 })
    }
    await press('cartesia')
    expect([received(), lines()]).toEqual([[0, 3, 0], [0, 1]])
    await press('elevenlabs')
    expect([received(), lines()]).toEqual([[3, 3, 0], [1, 1]])
    // A second press of a row asks no page of voices again: the line alone, and whether the service answers is not asked for a line.
    await press('cartesia')
    expect([received(), lines()]).toEqual([[3, 4, 0], [1, 2]])
  })
})
