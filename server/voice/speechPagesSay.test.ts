import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { variableWritten } from '../../src/api/variables.mjs'
import { ELEVENLABS_SERVERS, elevenLabs } from './aloud/elevenlabs'
import { FAULTS } from './aloud/provider'
import { LINES_A_MINUTE, LINES_AT_ONCE, LISTS_A_MINUTE, MOST_CHARACTERS } from './aloud/routes'

const page = (name: string) => readFile(path.resolve(name), 'utf8')
/** A page as one line of text: its line breaks and the blanks around them as one blank. */
const flat = (text: string) => text.replace(/\s+/g, ' ')
const KEY_NAME = variableWritten('ELEVENLABS_API_KEY')
const URL_NAME = variableWritten('ELEVENLABS_URL')
const { keeps } = elevenLabs(async () => 'failed', 'made-up-key-of-no-service-0005', ELEVENLABS_SERVERS[0])
const thousands = MOST_CHARACTERS.toLocaleString('en-US')
const host = ELEVENLABS_SERVERS[0].slice('https://'.length)

describe('the pages on a line that is read aloud by a speech service', () => {
  it('SECURITY.md says what leaves the computer, to whom, when, how much, what the service keeps, where the key is and how to switch it off', async () => {
    const said = flat(await page('SECURITY.md'))
    const point = said.slice(said.indexOf('- **Speech read aloud.**'), said.indexOf('- **The live feed.**'))
    expect(point.length).toBeGreaterThan(200)
    for (const words of [
      `\`${KEY_NAME}\``,
      `\`${URL_NAME}\``,
      `\`${host}\``,
      'Without the variable nothing is sent',
      'the text of that line, the id of a voice, and your key in a header',
      'Whatever answers on that port gets the text and the key',
      'looks like a secret is left out',
      'a help, not a promise',
      'see "Who can reach it"',
      `${LINES_A_MINUTE} lines of ${thousands} characters`,
      `${LISTS_A_MINUTE} lists of voices in a minute`,
      keeps,
      'written to no file and no log',
      "no agent's program is handed it",
    ])
      expect(point, words).toContain(words)
  })

  it('docs/api.md says what the two routes answer with and without the key, the bounds and the answers of a fault', async () => {
    const said = flat(await page('docs/api.md'))
    const part = said.slice(said.indexOf('`GET /api/voice/voices` and `POST /api/voice/aloud` answer'), said.indexOf('## Linked diagrams'))
    expect(part.length).toBeGreaterThan(200)
    for (const words of [
      `\`${KEY_NAME}\``,
      `\`${URL_NAME}\``,
      `\`${ELEVENLABS_SERVERS[0]}\``,
      '`{ providers: [] }`, the second `404`, "This server has no such speech service.", and nothing is sent',
      `at most ${thousands} characters`,
      `at most ${LINES_A_MINUTE} lines and asks for ${LISTS_A_MINUTE} lists in a minute`,
      `${['zero', 'one', 'two', 'three', 'four'][LINES_AT_ONCE]} at once`,
      'one of six sentences',
    ])
      expect(part, words).toContain(words)
    expect(Object.keys(FAULTS)).toHaveLength(6)
    for (const { status } of Object.values(FAULTS)) expect(part, String(status)).toContain(`\`${status}\``)
    expect(said).not.toContain('read nothing aloud')
  })

  it('docs/running.md names the two variables beside those of the hearing, and what holds where they are unset', async () => {
    const said = flat(await page('docs/running.md'))
    const part = said.slice(said.indexOf('Read aloud: a server started with'), said.indexOf('## Pictures'))
    for (const words of [KEY_NAME, URL_NAME, variableWritten('HEAR_URL'), 'Unset, nothing is sent', `unset, it is ${ELEVENLABS_SERVERS[0]}`]) expect(said, words).toContain(words)
    expect(part).toContain(URL_NAME)
  })
})
