import { describe, expect, it } from 'vitest'
import { variableWritten } from '../../api/variables.mjs'
import { answerOnceId } from './commands'
import { serviceDoor } from './serviceDoor'
import { ANSWER_ONCE_HINT, ANSWER_ONCE_TITLE, answerOnceHint, answerOnceKeywords, answerOnceTitle, NO_SERVICE, notHanded, SPEECH_SERVICES } from './words'

const json = (value: unknown, status = 200): Response => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
const VOICES = { voices: [{ id: 'voice_one', name: 'One', language: 'en' }] }
const ready = (id: string) => ({ id, name: id, keeps: '', ready: true })
const asleep = (id: string) => ({ id, name: id, keeps: '', ready: false, missing: 'A key.' })

/** A server that has these services, and every path that the page asked it: a page of voices of a service that it has not is answered 404. */
function server(providers: { id: string }[]) {
  const asked: string[] = []
  const fetch = async (path: string): Promise<Response> => {
    asked.push(path)
    if (path === '/api/voice/voices') return json({ providers })
    return providers.some((one) => path === `/api/voice/voices?provider=${one.id}`) ? json(VOICES) : json({ error: 'This server has no such speech service.' }, 404)
  }
  return { asked, door: serviceDoor({ fetch, sounder: { ready: () => {}, play: () => {}, silence: () => {} } }) }
}

describe('the speech services that the rows of the last answer name', () => {
  it('are one closed table, in the order of the server: the id that the server lists each under, its name and its variable', () => {
    expect(SPEECH_SERVICES.map(({ id, name, variable }) => [id, name, variable])).toEqual([
      ['elevenlabs', 'ElevenLabs', 'ELEVENLABS_API_KEY'],
      ['cartesia', 'Cartesia', 'CARTESIA_API_KEY'],
    ])
  })

  it('make every title, second line, resting sentence and id of a row: the first row reads as it did, and the words eleven labs stay with it alone', () => {
    const [first, second] = SPEECH_SERVICES
    expect([answerOnceId(first), ANSWER_ONCE_TITLE, ANSWER_ONCE_HINT, answerOnceKeywords(first)]).toEqual(['voice.answerOnce', 'Have ElevenLabs read the last answer', 'Sends the first lines of the answer to ElevenLabs', 'eleven labs once'])
    expect([answerOnceId(second), answerOnceTitle(second), answerOnceHint(second), answerOnceKeywords(second)]).toEqual(['voice.answerOnce.cartesia', 'Have Cartesia read the last answer', 'Sends the first lines of the answer to Cartesia', 'once'])
    expect(SPEECH_SERVICES.map(notHanded)).toEqual(SPEECH_SERVICES.map((service) => `Needs ${variableWritten(service.variable)}.`))
    expect(NO_SERVICE).toBe(`No speech service is ready: start the server with ${variableWritten('ELEVENLABS_API_KEY')} or ${variableWritten('CARTESIA_API_KEY')} set.`)
  })

  it.each<[string, { id: string }[]]>([
    ['alone', [ready('cartesia')]],
    ['beside the first service', [ready('elevenlabs'), ready('cartesia')]],
    ['listed before the first service', [ready('cartesia'), ready('elevenlabs')]],
    ['beside a first service that is not ready', [asleep('elevenlabs'), ready('cartesia')]],
  ])('are each asked alone by a press of their row, whatever else the server has: Cartesia %s is asked for one page of its voices, and no list', async (_what, providers) => {
    const { asked, door } = server(providers)
    expect(typeof (await door.speaker('cartesia'))).toBe('object')
    expect(asked).toEqual(['/api/voice/voices?provider=cartesia'])
  })

  it.each<[string, { id: string }[]]>([
    ['has the second service alone', [ready('cartesia')]],
    ['has no service', []],
    ['has a service that the app cannot name', [ready('made-up')]],
    ['has a service whose id is the name of the row in other letters', [ready('ElevenLabs')]],
  ])('never stand in for one another: a press of the row of ElevenLabs on a server that %s asks for the voices of ElevenLabs alone and sends no line', async (_what, providers) => {
    const { asked, door } = server(providers)
    expect(await door.speaker('elevenlabs')).toBe('none')
    expect(asked).toEqual(['/api/voice/voices?provider=elevenlabs'])
  })
})
