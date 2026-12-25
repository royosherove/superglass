import { describe, expect, it } from 'vitest'
import { variableNames, variableWritten } from '../../src/api/variables.mjs'
import type { Variable } from '../../src/api/variables.mjs'
import { HEAR_URL } from './hear/program'
import { MOST_KEY } from './speechServices'
import { countingListener } from './testing/countingListener'
import { startStandInCartesia } from './testing/standInCartesia'
import { startStandInElevenLabs } from './testing/standInElevenLabs'
import { service } from './testing/voiceServer'

/** Two keys that no service ever gave, one for each service: plainly made up. */
const FIRST_KEY = 'made-up-key-of-no-service-0031'
const SECOND_KEY = 'made-up-key-of-no-service-0032'
const OTHER_SITE = { Origin: 'http://127.0.0.1:9', 'Sec-Fetch-Site': 'cross-site' }

/** Both stand-ins, a listener in the place of the Whisper program, and the variables that name them, the key under the name at this place of its names. */
async function standIns(nameAt = 0) {
  const [first, second, whisper] = [await startStandInElevenLabs(FIRST_KEY), await startStandInCartesia(SECOND_KEY), await countingListener()]
  const named = (name: Variable) => variableNames(name)[nameAt]
  return {
    first,
    second,
    whisper,
    hear: { [HEAR_URL]: `${whisper.url}/inference` },
    firstKey: { [named('ELEVENLABS_API_KEY')]: FIRST_KEY, [named('ELEVENLABS_URL')]: first.url },
    secondKey: { [named('CARTESIA_API_KEY')]: SECOND_KEY, [named('CARTESIA_URL')]: second.url },
    received: () => [first.asked.length, second.asked.length, whisper.asked()],
  }
}

const asked = async (url: string, query = '', headers: Record<string, string> = {}): Promise<[number, string]> => {
  const answer = await fetch(`${url}/api/voice${query}`, { headers })
  return [answer.status, await answer.text()]
}
const HEARS = '"hear":{"way":"whisper","where":"this machine","answers":true}'

describe('GET /api/voice says which speech services the server was handed', () => {
  it.each([0, 1])('by their ids, ElevenLabs first, with no key, each key alone and both, under the name of the variables at place %i', async (nameAt) => {
    const made = await standIns(nameAt)
    const answers: string[][] = []
    for (const keys of [{}, made.firstKey, made.secondKey, { ...made.secondKey, ...made.firstKey }]) {
      const url = await service({ ...made.hear, ...keys })
      answers.push([(await asked(url))[1], (await asked(url, '?only=speech'))[1]])
    }
    expect(answers).toEqual([
      [`{${HEARS}}`, '{"speech":[]}'],
      [`{${HEARS},"speech":["elevenlabs"]}`, '{"speech":["elevenlabs"]}'],
      [`{${HEARS},"speech":["cartesia"]}`, '{"speech":["cartesia"]}'],
      [`{${HEARS},"speech":["elevenlabs","cartesia"]}`, '{"speech":["elevenlabs","cartesia"]}'],
    ])
    expect(variableNames('CARTESIA_API_KEY')).toHaveLength(2)
  })

  it('names no service for a key or an address that is not taken', async () => {
    const made = await standIns()
    const [key, address] = [variableWritten('CARTESIA_API_KEY'), variableWritten('CARTESIA_URL')]
    for (const odd of [{ [key]: 'made up key' }, { [key]: 'k'.repeat(MOST_KEY + 1) }, { [address]: 'http://localhost:9' }, { [address]: `${made.second.url}/` }]) {
      const url = await service({ ...made.secondKey, ...odd })
      expect([(await asked(url, '?only=speech'))[1], (await asked(url))[1].includes('speech')]).toEqual(['{"speech":[]}', false])
    }
  })

  it('with ids alone: no letter of a key and no address of a service stands in either form of the answer', async () => {
    const made = await standIns()
    const url = await service({ ...made.hear, ...made.firstKey, ...made.secondKey })
    const said = (await asked(url))[1] + (await asked(url, '?only=speech'))[1]
    for (const kept of [FIRST_KEY, SECOND_KEY, FIRST_KEY.slice(0, 8), made.first.url, made.second.url, String(made.first.port), String(made.second.port), String(made.whisper.url)]) expect(said).not.toContain(kept)
  })

  it('and asks nobody for the form only=speech: 50 askings reach no service and no Whisper program, and the plain form asks the program as before', async () => {
    const made = await standIns()
    const url = await service({ ...made.hear, ...made.firstKey, ...made.secondKey })
    for (let at = 0; at < 50; at++) expect(await asked(url, '?only=speech')).toEqual([200, '{"speech":["elevenlabs","cartesia"]}'])
    expect(made.received()).toEqual([0, 0, 0])
    expect(await asked(url)).toEqual([200, `{${HEARS},"speech":["elevenlabs","cartesia"]}`])
    expect(await asked(url, '?only=hear')).toEqual([200, `{${HEARS},"speech":["elevenlabs","cartesia"]}`])
    expect(made.received()).toEqual([0, 0, 2])
  })

  it('to whom it answered before: a page of another site is refused in both forms and a program that sends neither header is answered', async () => {
    const made = await standIns()
    const url = await service({ ...made.hear, ...made.secondKey })
    expect([(await asked(url, '', OTHER_SITE))[0], (await asked(url, '?only=speech', OTHER_SITE))[0]]).toEqual([403, 403])
    expect([(await asked(url))[0], (await asked(url, '?only=speech'))[0]]).toEqual([200, 200])
    expect((await asked(url, '?only=speech', { 'Sec-Fetch-Site': 'same-origin' }))[1]).toBe('{"speech":["cartesia"]}')
  })
})
