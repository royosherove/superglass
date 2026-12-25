import { describe, expect, it } from 'vitest'
import { serviceDoor } from './serviceDoor'
import { ANSWER_ONCE_HINT, ANSWER_ONCE_SERVICE, ANSWER_ONCE_TITLE } from './words'

const json = (value: unknown): Response => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } })
const VOICES = { voices: [{ id: 'voice_one', name: 'One', language: 'en' }] }
const ready = (id: string) => ({ id, name: id, keeps: '', ready: true })
const asleep = (id: string) => ({ id, name: id, keeps: '', ready: false, missing: 'A key.' })

/** A server that lists these services, and every path that the page asked it. */
function server(providers: unknown[]) {
  const asked: string[] = []
  const fetch = async (path: string): Promise<Response> => {
    asked.push(path)
    return json(path === '/api/voice/voices' ? { providers } : VOICES)
  }
  return { asked, door: serviceDoor({ fetch, sounder: { ready: () => {}, play: () => {}, silence: () => {} } }) }
}

describe('the speech service that the row of the last answer names', () => {
  it('is one service, by the id that the server lists it under, and the title and the second line of the row say its name', () => {
    expect(ANSWER_ONCE_SERVICE).toEqual({ id: 'elevenlabs', name: 'ElevenLabs' })
    expect([ANSWER_ONCE_TITLE, ANSWER_ONCE_HINT]).toEqual([`Have ${ANSWER_ONCE_SERVICE.name} read the last answer`, `Sends the first lines of the answer to ${ANSWER_ONCE_SERVICE.name}`])
  })

  it.each<[string, unknown[]]>([
    ['alone', [ready('elevenlabs')]],
    ['beside a second service', [ready('elevenlabs'), ready('cartesia')]],
    ['after a service that is not ready', [asleep('cartesia'), ready('elevenlabs')]],
  ])('is asked for one page of its voices where it is the first that says ready, %s', async (_what, providers) => {
    const { asked, door } = server(providers)
    expect(typeof (await door.speaker())).toBe('object')
    expect(asked).toEqual(['/api/voice/voices', '/api/voice/voices?provider=elevenlabs'])
  })

  it.each<[string, unknown[]]>([
    ['a second service alone', [ready('cartesia')]],
    ['a second service while the named one is not ready', [asleep('elevenlabs'), ready('cartesia')]],
    ['a second service listed before the named one', [ready('cartesia'), ready('elevenlabs')]],
    ['a service that the app cannot name', [ready('made-up')]],
    ['a service whose id is the name of the row in other letters', [ready('ElevenLabs')]],
  ])('is the only one that a press asks: where the first that says ready is %s, no page of voices is asked for and no line is sent', async (_what, providers) => {
    const { asked, door } = server(providers)
    expect(await door.speaker()).toBe('none')
    expect(asked).toEqual(['/api/voice/voices'])
  })
})
