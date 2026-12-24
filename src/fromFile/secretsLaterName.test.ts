import { describe, expect, it } from 'vitest'
import { CHECKED_MOST, HANDED_MOST } from './bounds'
import { namedOn, seemsSecret } from './secrets'
import type { Seems } from './secrets'
import { unitsAsked } from './testing/asked'
import { lineOf, madeTrace, says } from './testing/madeTraces'
import type { MadeAttribute } from './testing/madeTraces'

/** A made-up value, joined from three parts so that no line of this file holds it whole. */
const VALUE = `${'Hk4'}${'loom'}${'Wy72'}`

/** The words that end the name of a secret, each joined from two halves. */
const PASSWORD = `${'pass'}${'word'}`
const TOKEN = `${'to'}${'ken'}`
const KEY = `${'api'}${'_key'}`
const SECRET = `${'sec'}${'ret'}`

/** The pair of a made-up weaving mill: an attribute named as a password is, with a plain text. */
const PAIR = says(`mill.${PASSWORD}`, VALUE)

/** The writings of a trace that lay a whole batch on one line. */
const ON_ONE_LINE = ['one line', 'blanks after the marks', 'a batch a line'] as const

const under = (looks: string, line: number): Seems => ({ line, looks: `${looks} set to a plain value under its name`, mayBeSent: true })
const plain = (looks: string, line = 1): Seems => ({ line, looks: `${looks} set to a plain value`, mayBeSent: true })

/** A key of a span, written before its attributes on the line. */
const withKey = (member: string, attributes: readonly MadeAttribute[]) => (writing: (typeof ON_ONE_LINE)[number]): string =>
  madeTrace(attributes, writing).replaceAll('"kind"', `${member},"kind"`)
const withAttribute = (key: string, text: string) => (writing: (typeof ON_ONE_LINE)[number]): string => madeTrace([says(key, text), PAIR], writing)

/** A resource of a Terraform file with a heredoc of one line. */
const HEREDOC = (line: string): string => ['resource "mill_note" "loom" {', '  body = <<EOT', line, 'EOT', '}', ''].join('\n')

/** What stands on the line before the pair: a name that ends as a secret's does, set to no plain value. */
const BEFORE_THE_PAIR: readonly (readonly [string, (writing: (typeof ON_ONE_LINE)[number]) => string])[] = [
  ['a key of such a name set to the word null', withKey(`"${TOKEN}":null`, [PAIR])],
  ['a key of such a name set to an empty object', withKey(`"${KEY}":{}`, [PAIR])],
  ['a statement of a database that sets such a column to null', withAttribute('db.statement', `UPDATE weavers SET reset_${TOKEN} = null WHERE id = 7`)],
  ['a statement of a database that compares such a column with a named variable', withAttribute('db.statement', `SELECT 1 FROM weavers WHERE ${KEY} = $loom`)],
  ['a route with such a name set to a part in braces', withAttribute('url.template', `/reset?${TOKEN}={${TOKEN}}`)],
  ['an address with such a name set to a hidden part in angle brackets', withAttribute('url.full', `http://127.0.0.1:15901/cb?access_${TOKEN}=<hidden>`)],
  ['a message of an error with such a name set to a hidden part', withAttribute('exception.message', `sign-in failed: ${PASSWORD}=<hidden>`)],
  ['such a name set to a placeholder that opens and never closes, with 490 units of other text behind it', withAttribute('loom.note', `${TOKEN}=<hidden ${'thread '.repeat(70)}`)],
]

describe('a line that holds several names that end as the name of a secret does is read name by name', () => {
  it.each(BEFORE_THE_PAIR.flatMap(([what, made]) => ON_ONE_LINE.map((writing) => [what, writing, made(writing)] as const)))(
    'a pair of a trace is stopped at a later name of the line, with the way on and no value in the answer: behind %s, %s',
    (_, __, text) => {
      const seems = seemsSecret('trace.json', text)
      expect(seems).toEqual(under('a password', lineOf(text, VALUE)))
      expect(JSON.stringify(seems)).not.toContain(VALUE)
    },
  )

  it.each([
    ['a map whose first such name is set to the word null', `{ ${TOKEN}: null, ${PASSWORD}: "${VALUE}" }`, 'a password'],
    ['a map whose first such name is set to a placeholder', `mill: { "${SECRET}": "<kept elsewhere>", "${KEY}": "${VALUE}" }`, 'a key'],
    ['a map whose first such name is set to an object', `{"${SECRET}":{"name":"loom-keys","${PASSWORD}":"${VALUE}"}}`, 'a password'],
    ['an address whose first such name is set to a part in braces', `GET /srv/loom/cb?${TOKEN}={${TOKEN}}&${KEY}=${VALUE}`, 'a key'],
    ['an address whose first such name is set to the word null', `/srv/loom/spin?${TOKEN}=null&${SECRET}=${VALUE}`, 'a secret'],
    ['settings joined by semicolons whose first such name is set to a reference', `Loom=north;${TOKEN}=$LOOM_${TOKEN.toUpperCase()};${PASSWORD}=${VALUE};`, 'a password'],
    ['three such names set to no plain value before the one that is', `${TOKEN}=null ${KEY}="" ${SECRET}=\${LOOM} ${PASSWORD}=${VALUE}`, 'a password'],
  ])('a name set to a plain value is stopped at a later name of the line, with what THAT name looks like: %s', (_, line, looks) => {
    const seems = seemsSecret('settings.txt', `spindles: 40\n${line}\n`)
    expect(seems).toEqual(plain(looks, 2))
    expect(JSON.stringify(seems)).not.toContain(VALUE)
  })

  it('answers by the first name that is set where that one is set to a plain value, as it stands', () => {
    expect(seemsSecret('settings.txt', `${TOKEN}=abc ${PASSWORD}=${VALUE}`)).toEqual(plain('a token'))
    expect(seemsSecret('settings.txt', `"${TOKEN}":"","${PASSWORD}":null`)).toEqual(plain('a token'))
  })

  it('lets a line go on which no later name is set to a plain value, and the name that is set first speaks for the lines under it', () => {
    expect(seemsSecret('settings.txt', `{"${TOKEN}":null,"${KEY}":{},"${PASSWORD}":"<hidden>","${SECRET}":""}`)).toBeNull()
    expect(seemsSecret('settings.txt', `${TOKEN}: null # ${PASSWORD}\n  value: ${VALUE}\n`)).toEqual(under('a token', 2))
  })

  it('a line of a heredoc of a Terraform file is read name by name too, by the short forms of its names', () => {
    const short = HEREDOC(`export LOOM_${TOKEN.toUpperCase()}=$SPARE LOOM_PASS=${VALUE}`)
    expect(seemsSecret('notes.tf', short)).toEqual(under('a password', 3))
    expect(seemsSecret('notes.tf', HEREDOC(`LOOM_${TOKEN.toUpperCase()}=null LOOM_${PASSWORD.toUpperCase()}=${VALUE}`))).toEqual(plain('a password', 3))
    expect(seemsSecret('notes.tf', HEREDOC(`export LOOM_${TOKEN.toUpperCase()}=$SPARE LOOM_PASS=$LOOM_PASS`))).toBeNull()
  })
})

describe('the honest lines that set such a name to a reference are answered as before', () => {
  const UPPER = PASSWORD.toUpperCase()

  it.each([
    ['a compose file: a reference of the shell', 'compose.yaml', `      POSTGRES_${UPPER}: \${POSTGRES_${UPPER}}`],
    ['a template: a dynamic reference to a kept secret', 'template.yaml', `      MasterUser${'Pass'}${'word'}: '{{resolve:secretsmanager:loom-db-${SECRET}:SecretString:${PASSWORD}}}'`],
    ['a workflow: an expression between two pairs of braces', 'release.yml', `          NPM_${TOKEN.toUpperCase()}: \${{ secrets.LOOM_${TOKEN.toUpperCase()} == '' && secrets.SPARE || secrets.LOOM_${TOKEN.toUpperCase()} }}`],
    ['a template of a chart: a call that asks for the value', 'deployment.yaml', `  ${TOKEN}: {{ required "a ${TOKEN}: set loom.${TOKEN}" .Values.loom.${TOKEN} | quote }}`],
    ['a Terraform line: a condition that ends in the word null', 'main.tf', `resource "mill_db" "loom" {\n  ${PASSWORD} = var.loom_${PASSWORD} != "" ? var.loom_${PASSWORD} : null\n}`],
    ['a Terraform line: a condition that ends in a reference', 'main.tf', `resource "mill_db" "loom" {\n  ${PASSWORD} = var.spare ? var.loom_${PASSWORD} : var.spare_${PASSWORD}\n}`],
    ['the same condition in a file of any other name', 'settings.txt', `  ${PASSWORD} = var.loom_${PASSWORD} != "" ? var.loom_${PASSWORD} : null`],
    ['a page for people: a placeholder in angle brackets', 'README.md', `Set LOOM_${KEY.toUpperCase()}=<your ${KEY}: ask the keeper of the loom> before the first run.`],
  ])('%s', (_, name, text) => {
    expect(seemsSecret(name, text)).toBeNull()
  })
})

describe('the work of reading a line name by name, counted in the units its patterns are asked of and in the steps of its walk', () => {
  /** What a line costs: the units that the patterns of the rule are asked of, and the steps that the walk of its values takes. */
  const work = (line: string, most: number): { asked: number; steps: number; seems: Seems | null } => {
    const walked = { steps: 0 }
    namedOn(line, undefined, undefined, walked)
    let seems: Seems | null = null
    const asked = unitsAsked(() => {
      seems = seemsSecret('', line, true, most)
    })
    return { asked, steps: walked.steps, seems }
  }
  /** A count for each unit of a line, in tenths. */
  const tenths = (count: number, line: string): number => Math.round((10 * count) / line.length)
  const OPEN_REFERENCE = `$${'{'}`

  it.each([
    // The seven marks and the names are asked of every unit once, the first name that is set of what follows it twice, and each later name of its own value: of its two quotes, and whether it is a reference.
    ['the word null and a comma', `${TOKEN}:null,`, [665_368, 21_816], [23_259_280, 762_600]],
    ['an empty object', `${TOKEN}:{} `, [619_922, 0], [21_670_472, 0]],
    // A mark that never closes is looked for once in each unit, whichever value asks for it.
    ['the opening of a placeholder that never closes', `${TOKEN}=<a `, [633_252, 73_319], [22_136_502, 2_563_169]],
    ['the opening of a reference that holds the name set again', `${TOKEN}=${OPEN_REFERENCE}${TOKEN}=`, [717_588, 117_908], [25_113_256, 4_121_964]],
    ['the word null with 400 blanks behind it', `${TOKEN}=null${' '.repeat(400)}`, [599_532, 584], [21_032_060, 20_460]],
    ['the opening of a placeholder, of a reference and of a call in turn, none of which closes', `${TOKEN}=<a ${TOKEN}=${OPEN_REFERENCE}a ${TOKEN}=$(a `, [643_130, 196_409], [22_489_947, 6_869_874]],
  ] as const)(
    'a line made again and again of a name set to %s asks its patterns of each unit twelve times at the most and walks each unit five times at the most, at 60,000 units and at 2 MB alike',
    { timeout: 120_000 },
    (_, unit, handed, checked) => {
      const each = ([most, [asked, steps]]: readonly [number, readonly [number, number]]): number[] => {
        const line = unit.repeat(Math.floor(most / unit.length))
        expect(work(line, most)).toEqual({ asked, steps, seems: null })
        expect(asked).toBeLessThanOrEqual(12 * line.length)
        expect(steps).toBeLessThanOrEqual(5 * line.length)
        return [tenths(asked, line), tenths(steps, line)]
      }
      expect(each([CHECKED_MOST, checked])).toEqual(each([HANDED_MOST, handed]))
    },
  )

  it('a line of a heredoc under the name of a Terraform file asks its patterns of each unit twelve times at the most', () => {
    const text = HEREDOC(`${TOKEN}:null,`.repeat(Math.floor((HANDED_MOST - 60) / 11)))
    expect(seemsSecret('notes.tf', text)).toBeNull()
    expect(unitsAsked(() => seemsSecret('notes.tf', text))).toBe(668_426)
    expect(668_426).toBeLessThanOrEqual(12 * text.length)
  })
})
