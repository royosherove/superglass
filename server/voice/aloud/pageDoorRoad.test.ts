import { describe, expect, it, vi } from 'vitest'
import { variableWritten } from '../../../src/api/variables.mjs'
import { parseRichText } from '../../../src/ui/agent/textBlocks'
import { serviceDoor } from '../../../src/ui/voice/serviceDoor'
import { MOST_SOUND_BYTES as SOUND_OF_THE_PAGE } from '../../../src/voice/aloud/fetchedVoice'
import { lineThatGoes, MOST_OF_THE_ROAD } from '../../../src/voice/aloud/lineThatGoes'
import { madeUp } from '../../../src/voice/aloud/testing/kindsByWays'
import { THE_REST } from '../../../src/voice/aloud/whatIsRead'
import { LEFT_OUT } from '../../../src/voice/aloud/withoutSecrets'
import { STAND_IN_SOUND, STAND_IN_VOICES, startStandInElevenLabs } from '../testing/standInElevenLabs'
import { OWN_LIST, ownLine, service } from '../testing/voiceServer'
import { MOST_CHARACTERS, MOST_SOUND_BYTES } from './routes'

const FIRST = 'First the builder.'
const LAST = 'Then the judge.'

/**
 * The door of the app's page, asking this server as a browser would for the page: the server was started with
 * a key that this row counts out, and its ElevenLabs is the stand-in on this computer.
 */
async function page() {
  const key = `made-up-${madeUp(24, 96)}`
  const standIn = await startStandInElevenLabs(key)
  const url = await service({ [variableWritten('ELEVENLABS_API_KEY')]: key, [variableWritten('ELEVENLABS_URL')]: standIn.url })
  const played: number[] = []
  const door = serviceDoor({
    // A browser writes where a request of the app's own page comes from: its origin on a line, its site on a list.
    fetch: (path, init) => fetch(url + path, { ...init, headers: { ...(init?.headers as Record<string, string> | undefined), ...(init?.method === 'POST' ? ownLine(url) : OWN_LIST) } }),
    sounder: {
      ready: () => {},
      play(sound, tell) {
        played.push(sound.byteLength)
        tell('ended')
      },
      silence: () => {},
    },
  })
  return { standIn, door, played }
}

describe('the line that the page makes of an answer, through the server to the speech service', () => {
  it.each<[string, string, string, boolean]>([
    ['with no find', [FIRST, LAST].join('\n'), `${FIRST} ${LAST}`, false],
    ['with the sentence where a line was left out', [FIRST, `api_key: ${madeUp(20, 97)}`, LAST].join('\n'), `${FIRST} ${LEFT_OUT} ${THE_REST}`, true],
  ])('reaches the service to the byte, %s', async (_name, answer, line, leftOut) => {
    const { standIn, door, played } = await page()
    const goes = lineThatGoes('done', answer, parseRichText)
    expect(goes).toEqual({ line, leftOut })
    const speaker = await door.speaker()
    if (typeof speaker === 'string') throw new Error(speaker)
    const told: string[] = []
    speaker.speak(line, (news) => told.push(news))
    await vi.waitFor(() => expect(told).toEqual(['began', 'ended']), { timeout: 20_000 })
    const lines = standIn.asked.filter((one) => one.method === 'POST')
    expect(lines.map((one) => [one.path.split('?')[0], (JSON.parse(one.body) as { text?: unknown }).text])).toEqual([[`/v1/text-to-speech/${STAND_IN_VOICES[0].voice_id}/stream`, line]])
    expect(played).toEqual([STAND_IN_SOUND.length])
  })

  it('counts a line and a sound as the server counts them', () => {
    expect([MOST_OF_THE_ROAD, SOUND_OF_THE_PAGE]).toEqual([MOST_CHARACTERS, MOST_SOUND_BYTES])
  })
})
