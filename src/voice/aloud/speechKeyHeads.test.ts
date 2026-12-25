import { describe, expect, it } from 'vitest'
import { variableWritten } from '../../api/variables.mjs'
import { NO_SERVICE, notHanded, SPEECH_SERVICES } from '../../ui/voice/words'
import { madeUp } from './testing/kindsByWays'
import { LEFT_OUT, withoutSecrets } from './withoutSecrets'

const MOST = 4000
const FIRST = 'First the builder.'
const LAST = 'Then the judge.'
/** The head that the pages of Cartesia write before a key, put together here and typed whole nowhere in a row. */
const HEAD = ['sk', 'car', ''].join('_')
/** The signs that follow the head in a made-up key: small letters and digits, which a run of signs alone does not give away. */
const SIGNS = 'abcdefghijklmnopqrstuvwxyz0123456789'
const key = (count: number): string => HEAD + madeUp(count, 300 + count, SIGNS)
/** True where no eight signs in a row of the value stand in what goes on. */
const gone = (back: string, value: string): boolean => Array.from({ length: value.length - 7 }, (_, at) => value.slice(at, at + 8)).every((piece) => !back.includes(piece))

const WAYS: [string, (said: string) => string][] = [
  ['alone on a line', (said) => [FIRST, said, LAST].join('\n')],
  ['inside a sentence', (said) => [FIRST, `The key is ${said} for you.`, LAST].join('\n')],
  ['in inline code', (said) => [FIRST, `Use \`${said}\` for the voice.`, LAST].join('\n')],
  ['behind the word Bearer', (said) => [FIRST, `Authorization: Bearer ${said}`, LAST].join('\n')],
  ['over a line break, with sixteen signs behind the head before the break', (said) => [FIRST, said.slice(0, HEAD.length + 16), said.slice(HEAD.length + 16), LAST].join('\n')],
]

describe('a key of Cartesia in a line that is to be read aloud', () => {
  describe.each([16, 24, 40, 200])('the head with %i made-up signs behind it', (count) => {
    it.each(WAYS)('is left out %s', (_way, lay) => {
      const said = key(count)
      const back = withoutSecrets(lay(said), MOST)
      expect([back.includes(LEFT_OUT), gone(back, said.slice(0, HEAD.length + 16)), back.includes(FIRST)]).toEqual([true, true, true])
    })
  })

  it('goes on with eight signs behind the head: the form asks for sixteen', () => {
    const text = [FIRST, `The key is ${key(8)} for you.`, LAST].join('\n')
    expect(withoutSecrets(text, MOST)).toBe(text)
  })
})

describe('an honest line about the keys of the speech services', () => {
  const NAMES = (['ELEVENLABS_API_KEY', 'ELEVENLABS_URL', 'CARTESIA_API_KEY', 'CARTESIA_URL'] as const).map((name) => variableWritten(name))

  it.each<[string, string]>([
    ['the head as the pages of the service write it, with three dots', `A key of Cartesia begins ${HEAD}...`],
    ['the head with a placeholder of fewer than sixteen signs', `Set the header to Bearer ${HEAD}your-key and ask again.`],
    ['the head alone', `Every key of that service begins with ${HEAD}.`],
    ['the names of the four variables', `The server reads ${NAMES.join(', ')}.`],
    ['the name of the header of ElevenLabs alone in a sentence', 'ElevenLabs takes the key in the header xi-api-key of each request.'],
    ['the message of the app that names both variables', NO_SERVICE],
    ...SPEECH_SERVICES.map((service): [string, string] => [`the reason of the row of ${service.name}`, notHanded(service)]),
  ])('is read whole: %s', (_what, line) => {
    for (const text of [line, [FIRST, line, LAST].join('\n')]) expect(withoutSecrets(text, MOST)).toBe(text)
  })
})

describe('a value behind the name of the header of ElevenLabs', () => {
  const NAME = ['xi', 'api', 'key'].join('-')
  const SHAPES: [string, (value: string) => string][] = [
    ['as a header line', (value) => `${NAME}: ${value}`],
    ['in a curl line', (value) => `curl -H "${NAME}: ${value}" https://api.example.com/v1/voices`],
    ['as a pair of an object', (value) => `{ "${NAME}": "${value}" }`],
  ]

  it.each(SHAPES.flatMap(([shape, lay]) => [16, 32, 64].map((count): [string, number, string] => [shape, count, lay(madeUp(count, 400 + count))])))('is left out %s, with %i made-up signs', (_shape, _count, line) => {
    expect(withoutSecrets([FIRST, line, LAST].join('\n'), MOST)).toBe([FIRST, LEFT_OUT, LAST].join('\n'))
  })

  it('is left out too where it is the name of a variable, the name of the header itself or a placeholder: the check tells no value from them, so no form is laid for this name', () => {
    const honest = [variableWritten('ELEVENLABS_API_KEY').slice(variableWritten('ELEVENLABS_API_KEY').indexOf('ELEVEN')), NAME, 'YOUR_API_KEY']
    const stopped = SHAPES.map(([, lay]) => honest.map((value) => withoutSecrets(lay(value), MOST) !== lay(value)))
    expect(stopped).toEqual(SHAPES.map(() => [true, true, true]))
  })
})
