import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { variableWritten } from '../../src/api/variables.mjs'
import { cartesia, CARTESIA_SERVER } from './aloud/cartesia'
import { ELEVENLABS_SERVERS, elevenLabs } from './aloud/elevenlabs'

const page = (name: string) => readFile(path.resolve(name), 'utf8')
/** A page as one line of text: its line breaks and the blanks around them as one blank. */
const flat = (text: string) => text.replace(/\s+/g, ' ')
const KEY_NAME = variableWritten('CARTESIA_API_KEY')
const URL_NAME = variableWritten('CARTESIA_URL')
const FIRST_KEY_NAME = variableWritten('ELEVENLABS_API_KEY')
const FIRST_URL_NAME = variableWritten('ELEVENLABS_URL')
const unasked = async () => 'failed' as const
const { keeps } = cartesia(unasked, 'made-up-key-of-no-service-0010', CARTESIA_SERVER)
const { keeps: firstKeeps } = elevenLabs(unasked, 'made-up-key-of-no-service-0011', ELEVENLABS_SERVERS[0])
const host = CARTESIA_SERVER.slice('https://'.length)

describe('the pages on a line that is read aloud by Cartesia', () => {
  it('SECURITY.md says the second service in the one point on speech: its key, its host and its address, that each service is sent its own key alone, that a list asks every service with a key, and what each service keeps', async () => {
    const said = flat(await page('SECURITY.md'))
    expect(said.split('- **Speech read aloud.**')).toHaveLength(2)
    const point = said.slice(said.indexOf('- **Speech read aloud.**'), said.indexOf('- **The live feed.**'))
    for (const words of [
      `\`${FIRST_KEY_NAME}\` set to your own key for ElevenLabs, or with \`${KEY_NAME}\` set to your own key for Cartesia`,
      'Without the variable nothing is sent to that service',
      `\`${host}\``,
      `the address \`${URL_NAME}\` names: that server, or a port of this computer`,
      'Each service is sent its own key and never the key of the other',
      'a list of services asks every service that has a key, with its own key and no text',
      `${firstKeeps} Its own pages said so in December 2026.`,
      `${keeps} Its own pages said so in November 2026.`,
      'The command named above sends text to ElevenLabs alone; no command of the app sends text to Cartesia.',
      'A press of it asks each service that has a key whether it answers, with its own key and no text.',
    ])
      expect(point, words).toContain(words)
  })

  it('docs/running.md names the two variables of Cartesia beside the two of ElevenLabs, and what holds where they are unset', async () => {
    const said = flat(await page('docs/running.md'))
    const part = said.slice(said.indexOf('Read aloud: a server started with'), said.indexOf('## Pictures'))
    for (const words of [FIRST_KEY_NAME, FIRST_URL_NAME, `${KEY_NAME} set to your own key for Cartesia`, 'unset, nothing is sent to it', `${URL_NAME} names a port of this computer; unset, it is ${CARTESIA_SERVER}`, 'lists both services, ElevenLabs first', 'The command of the app reads with ElevenLabs alone'])
      expect(part, words).toContain(words)
  })

  it('docs/api.md says the second service where the list, a page of voices and the sound are written: its key, its address, the word cartesia beside elevenlabs, and audio/mpeg for either', async () => {
    const said = flat(await page('docs/api.md'))
    const part = said.slice(said.indexOf('`GET /api/voice/voices` and `POST /api/voice/aloud` answer'), said.indexOf('## Linked diagrams'))
    for (const words of [
      `\`${FIRST_KEY_NAME}\` set to your own key for ElevenLabs, or with \`${KEY_NAME}\` set to your own key for Cartesia`,
      'With neither the first answers `{ providers: [] }`',
      '`elevenlabs` or `cartesia` and a server with both keys lists ElevenLabs first',
      '`provider=elevenlabs` or `provider=cartesia`',
      'the sound of either service as `audio/mpeg`',
      `For Cartesia it asks \`${CARTESIA_SERVER}\`, or the address that \`${URL_NAME}\` names: that server, or \`http://127.0.0.1:<port>\``,
      'Each service is sent its own key and never the key of the other, and the bounds count both services together',
    ])
      expect(part, words).toContain(words)
    const routes = said.indexOf('| | `/api/voice…` |')
    expect(said.slice(routes, routes + 400)).toContain('a line read aloud by ElevenLabs or Cartesia where the server was started with your key for it')
  })
})
