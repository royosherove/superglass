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
  it('SECURITY.md says the second service in the one point on speech: its key, its host and its address, that each service is sent its own key alone, that a line which holds one of the two keys is not sent, that a list asks every service with a key, and what each service keeps', async () => {
    const said = flat(await page('SECURITY.md'))
    expect(said.split('- **Speech read aloud.**')).toHaveLength(2)
    const point = said.slice(said.indexOf('- **Speech read aloud.**'), said.indexOf('- **The live feed.**'))
    for (const words of [
      `\`${FIRST_KEY_NAME}\` set to your own key for ElevenLabs, or with \`${KEY_NAME}\` set to your own key for Cartesia`,
      'Without the variable nothing is sent to that service',
      `\`${host}\``,
      `the address \`${URL_NAME}\` names: that server, or a port of this computer`,
      'Each service is sent its own key and never the key of the other. A line that holds one of these two keys, exactly as the server was started with it and where the key has eight characters or more, is not sent to a speech service; a key that is set under a variable\'s earlier name counts as one of them. A line of the text that looks like a secret is left out first',
      'a list of services asks every service that has a key, with its own key and no text',
      `${firstKeeps} Its own pages said so in December 2026.`,
      `${keeps} Its own pages said so in November 2026.`,
      'The app\'s page sends an answer only when you run “Have ElevenLabs read the last answer” or “Have Cartesia read the last answer” from the list of commands',
      'Each of the two commands sends text to the service that it names and to no other.',
      'A press asks the service of its row whether it answers, with its own key and no text, and asks no other service; with a voice that you chose it sends the line alone.',
      'Which voice reads for a service is kept in this browser\'s storage as an id. The app writes it only at a press in Settings: no agent, no drawing and no address of a page sets it, and it does not change which service an answer is sent to.',
      'Listing the voices of a service in Settings asks that service alone, with its own key and no text.',
      '**Hear it**, under that list, sends one fixed sentence of the app and the id of the marked voice to that service alone, with its own key, only at a press. It counts as one of the thirty lines that the server takes in a minute.',
      'A voice whose id holds one of these keys is refused, and nothing is sent: the key as the server was started with it, where the key has eight characters or more, or its letters and digits, eight or more, in any capitals, forward or backward, with any other characters between them. The word for the next page of voices is held to the same, and only a word that this server got from that service is sent back to it.',
      'When the page loads it asks its own server which services it was handed; the server answers from what it was started with and asks no service, so nothing is sent to a speech service before a press.',
    ])
      expect(point, words).toContain(words)
  })

  it('docs/running.md names the two variables of Cartesia beside the two of ElevenLabs, and what holds where they are unset', async () => {
    const said = flat(await page('docs/running.md'))
    const part = said.slice(said.indexOf('Read aloud: a server started with'), said.indexOf('## Pictures'))
    for (const words of [FIRST_KEY_NAME, FIRST_URL_NAME, `${KEY_NAME} set to your own key for Cartesia`, 'unset, nothing is sent to it', `${URL_NAME} names a port of this computer; unset, it is ${CARTESIA_SERVER}`, 'lists both services, ElevenLabs first', 'Each service has its own command in the app', 'A command whose service has no key is greyed and names the variable to set'])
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
