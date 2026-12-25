import { describe, expect, it } from 'vitest'
import { seemsSecret } from '../../fromFile/secrets'
import { madeUp } from './testing/kindsByWays'
import { LEFT_OUT, SECRET_NOT_READ, leftByFile, withoutSecrets } from './withoutSecrets'

const MOST = 1000
const signs = (text: string): number => [...text].length

// Every value below is made up and put together from two halves: no file of the repository holds a key of a true shape.
const PLAIN = `${'walnut'}${'42'}`
const SHORT = `${'qw12'}${'er34'}`

/** Twenty lines that the check stops, each of a made-up value. */
const STOPPED: string[] = [
  `aws_access_key_id = ${'AKIA'}${'QRSTUVWXYZABCDEF'}`,
  `GH: ${'ghp_'}${'z9Y8x7W6v5U4t3S2r1Q0p9O8'}`,
  `hook: ${'xoxb-'}${'9876543210-zyxwvutsrq'}`,
  `key: ${'sk-'}${'ant-zyxwvutsrqponmlkjihgfe'}`,
  `POSTGRES_PASSWORD: ${PLAIN}`,
  `client_secret = "${PLAIN}"`,
  `"auth_token": "${SHORT}",`,
  `api_key: ${SHORT}`,
  `SECRET_KEY = '${SHORT}'`,
  `client-key-data: ${'TUFERS1'}${'VUA=='}`,
  `curl -H "Authorization: Bearer ${'klmnopqrst'}${'klmnopqrst'}" https://ci.example.com/done`,
  `docker login -u ci -p ${PLAIN} registry.example.com`,
  `curl --user admin:${PLAIN} https://ci.example.com/job/build`,
  `//registry.example.com/:_authToken=${SHORT}`,
  `password: ${PLAIN}`,
  `token: ${SHORT}`,
  `db_password = "${PLAIN}"`,
  `The password is set here, password=${PLAIN}`,
  `Use this one, api_key=${SHORT}, for the build.`,
  `export DEPOT_TOKEN=${SHORT}`,
]

/** Thirty lines that an agent would say about passwords, keys and tokens, with no secret in them. */
const HONEST: string[] = [
  'I added a gate that asks for a password before the build starts.',
  'The key is read from the environment, never from the file.',
  'Your token has expired, so the last step was refused.',
  'Set the password in Settings and run it again.',
  'The API key of the model goes into the first box.',
  'No secret is written into the diagram.',
  'I moved the token check in front of the queue.',
  'The builder needs a key, and the judge needs none.',
  'Passwords are kept by the vault, the shape on the left.',
  'A token is spent for every thousand characters.',
  'The gate opens when the key matches.',
  'Rotate the password every ninety days.',
  'The secret store stands between the two layers.',
  'Which key should the reviewer use?',
  'I named the new shape Token budget.',
  'The password: it is asked once, at the start.',
  'Note: the token is not set yet.',
  'The key to this design is the loop at the end.',
  'An access key belongs to one account alone.',
  'The private key stays on your own computer.',
  'Sign in first, the secret is asked for after that.',
  'This step fails without a token.',
  'Authorization is checked by the gate, then the run goes on.',
  'The bearer of the token may start a run.',
  'I set the password box to hidden.',
  'Token: missing. Add one in Settings.',
  'The credentials are wrong, try the other key.',
  'api key, password and token are three names for the same idea here.',
  'Password is required',
  'Your key is ready.',
]

describe('a text that a speech service is to read', () => {
  it('comes back byte for byte where the check finds nothing: plain talk, other scripts and marks of no width', () => {
    const unseen = String.fromCodePoint(0x200b, 0x200d, 0xfeff, 0x202e)
    const texts = ['Add a gate after the builder.', 'one\ntwo\r\nthree\n', `café ${String.fromCodePoint(0x4f60, 0x597d)} ${String.fromCodePoint(0x1f600)} ${unseen} end`, '']
    for (const text of texts) expect(withoutSecrets(text, MOST)).toBe(text)
  })

  it.each(STOPPED.map((line, at) => [at + 1, line] as const))('leaves out stopped line %i as the middle of three, and says once that something was left out', (_at, line) => {
    expect(seemsSecret('', line)).toMatchObject({ line: 1, mayBeSent: true })
    expect(withoutSecrets(`First the builder.\n${line}\nThen the judge.`, MOST)).toBe(`First the builder.\n${LEFT_OUT}\nThen the judge.`)
  })

  it('has twenty such lines, each of its own', () => {
    expect(new Set(STOPPED).size).toBe(20)
  })

  it('says the sentence once for several lines, where the first of them stood, and alone where every line is stopped', () => {
    expect(withoutSecrets(['one', STOPPED[4], 'two', STOPPED[7], STOPPED[8], 'three'].join('\n'), MOST)).toBe(['one', LEFT_OUT, 'two', 'three'].join('\n'))
    expect(withoutSecrets([STOPPED[7], STOPPED[4]].join('\n'), MOST)).toBe(LEFT_OUT)
    expect(withoutSecrets(STOPPED[4], MOST)).toBe(LEFT_OUT)
  })

  it('hands on nothing but the sentence where a private key begins in the text, whatever its other lines hold', () => {
    const key = [`${'-----BEGIN RSA PRIVATE'} ${'KEY-----'}`, `${'MIIEow'}${'made'}`, `${'up0'}${'body'}`, `${'of1'}${'lines'}`, `${'-----END RSA PRIVATE'} ${'KEY-----'}`]
    expect(key).toHaveLength(5)
    expect(withoutSecrets(['Here it is.', ...key, 'Keep it.'].join('\n'), MOST)).toBe(LEFT_OUT)
    expect(withoutSecrets(key.join('\n'), MOST)).toBe(LEFT_OUT)
  })

  it.each([
    ['spoken', LEFT_OUT],
    ['read', SECRET_NOT_READ],
  ])('is one sentence of 60 letters at the most, in one line: the one that is %s', (_how, sentence) => {
    expect(sentence.length).toBeLessThanOrEqual(60)
    expect(sentence).toMatch(/^[A-Z][^.\n]*\.$/)
  })

  it('stops neither of its two sentences, alone and among other lines', () => {
    for (const sentence of [LEFT_OUT, SECRET_NOT_READ]) {
      expect(seemsSecret('', sentence)).toBeNull()
      expect(withoutSecrets(sentence, MOST)).toBe(sentence)
      expect(withoutSecrets(`First the builder.\n${sentence}\nThen the judge.`, MOST)).toBe(`First the builder.\n${sentence}\nThen the judge.`)
    }
  })

  /** The askings and the signs handed for a text: by the check of a file alone, and by the rounds of the answer after it. */
  const work = (text: string): { alone: { times: number; signs: number }; rounds: { times: number; signs: number } } => {
    const asked = { times: 0, signs: 0 }
    withoutSecrets(text, 1_000_000, asked)
    const alone = { times: 0, signs: 0 }
    leftByFile(text, alone, alone)
    return { alone, rounds: { times: asked.times - alone.times, signs: asked.signs - alone.signs } }
  }

  it('asks the check of a file alone of the text once and once more for each line that it leaves out, and then the answer in each of the two walks: once for a text with no find, once more after a line is left out, and once for five hundred lines that are each a find', () => {
    const count = (text: string): number[] => [work(text).alone.times, work(text).rounds.times]
    expect(count('one\ntwo\nthree')).toEqual([1, 2])
    expect(count(`one\n${STOPPED[7]}\nthree`)).toEqual([2, 4])
    expect(count(Array.from({ length: 500 }, (_, at) => `api_key: ${SHORT}${at}`).join('\n'))).toEqual([500, 2])
  })

  it('hands the checks in its rounds no more than a hundred and fifty-five signs for each sign of a text, at 1,000, 16,000 and 64,000 signs: that work grows with the text and not with its square, and the check of a file alone is asked once a line at the most', () => {
    /** As many lines of `line` as have `most` signs together, with `last` under them. */
    const filled = (most: number, line: (at: number) => string, last: string[] = []): string => {
      const lines: string[] = []
      for (let at = 0, signs = 0; (signs += line(at).length + 1) <= most; at++) lines.push(line(at))
      return [...lines, ...last].join('\n')
    }
    const makers: ((most: number) => string)[] = [
      // Lines that are each a find of the check of a file.
      (most) => filled(most, (at) => `api_key: ${SHORT}${at}`),
      // Lines of hashes above one find.
      (most) => filled(most, (at) => `- ${madeUp(40, 700 + at, '0123456789abcdef')}`, [STOPPED[7]]),
      // The name of a secret above values of twelve signs.
      (most) => `token:\n${filled(most, (at) => madeUp(12, 800 + at))}`,
      // Pairs of lines, each pair one run over its break.
      (most) => filled(most, (at) => madeUp(14, 900 + at)),
      // Plain sentences, and one long line with no blank.
      (most) => filled(most, () => 'First the builder, then the judge.'),
      (most) => 'ab1-'.repeat(most >> 2),
    ]
    for (const make of makers) {
      for (const most of [1_000, 16_000, 64_000]) {
        const text = make(most)
        const { alone, rounds } = work(text)
        expect(text.length).toBeGreaterThan(most * 0.9)
        expect(rounds.signs / text.length).toBeLessThanOrEqual(155)
        expect(alone.times).toBeLessThanOrEqual(text.split('\n').length)
      }
    }
  })

  it('is never longer than the bound with the sentence counted: the end gives way at a whole word, to the character', () => {
    const words = (count: number): string => Array.from({ length: count }, () => 'word').join(' ')
    // 1,000 signs with the stopped line in the middle: what is left with the sentence is over the bound.
    const head = words(100)
    const stopped = `pw=${SHORT}`.padEnd(20, '9')
    const tail = `${words(95)} ${String.fromCodePoint(0x1f600)}nd`
    const text = `${head}\npassword=${stopped}\n${tail}`
    expect(seemsSecret('', text)).toMatchObject({ line: 2 })
    const freed = withoutSecrets(text, MOST)
    expect(signs(freed)).toBeLessThanOrEqual(MOST)
    expect(freed.startsWith(`${head}\n${LEFT_OUT}\nword word`)).toBe(true)
    expect(freed.endsWith(' word')).toBe(true)
    expect(freed).not.toContain(SHORT)
    // A text of exactly the bound, its last line stopped and shorter than the sentence: the lines before give way.
    const full = `${words(197)}\ntoken: ${SHORT}`
    expect(signs(full)).toBe(1000)
    const cut = withoutSecrets(full, MOST)
    expect(signs(cut)).toBeLessThanOrEqual(MOST)
    expect(cut.endsWith(`word\n${LEFT_OUT}`)).toBe(true)
    // What fits is not cut: 1,000 to the character.
    const exact = `${words(188)}\n${'x'.repeat(5)}\ntoken: ${SHORT}`
    const kept = withoutSecrets(exact, MOST)
    expect([signs(kept), kept.endsWith(`xxxxx\n${LEFT_OUT}`)]).toEqual([1000, true])
  })

  it('stops so many of thirty honest lines about passwords, keys and tokens', () => {
    expect(new Set(HONEST).size).toBe(30)
    const stopped = HONEST.filter((line) => withoutSecrets(line, MOST) !== line)
    // Two: a word for a secret, a colon, and then plain words. Each is one line, so the sentence is all that is spoken of it.
    expect(stopped).toEqual(['The password: it is asked once, at the start.', 'Token: missing. Add one in Settings.'])
    expect(stopped.map((line) => seemsSecret('', line)?.looks)).toEqual(['a password set to a plain value', 'a token set to a plain value'])
    for (const line of stopped) expect(withoutSecrets(line, MOST)).toBe(LEFT_OUT)
  })
})
