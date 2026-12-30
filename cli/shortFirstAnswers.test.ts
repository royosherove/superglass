import { describe, expect, it } from 'vitest'
import { catalogue } from '../src/api'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'
import { OPS, OPS_RULES, opsReference } from './vocabulary'

/** The first answers of the command are short enough to be read whole, and each names the words that give the rest. */

/** The most words of a first answer: an agent program cuts off what is much longer. */
const FIRST_ANSWER_MOST = 1500

async function typed(...args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: { SUPERGLASS_PORT: '1' }, cwd: '/opt/nowhere', home: '/opt/nowhere/home' }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

async function printed(...args: string[]): Promise<string> {
  const { code, out } = await typed(...args)
  expect(code).toBe(EXIT.ok)
  return out
}

const words = (text: string): number => text.split(/\s+/).filter(Boolean).length

describe('apply --help', () => {
  it(`is ${FIRST_ANSWER_MOST} words at the most`, async () => {
    expect(words(await printed('apply', '--help'))).toBeLessThanOrEqual(FIRST_ANSWER_MOST)
  })

  it('has one line for each operation, in the order of the table, and the fields of none', async () => {
    const listed = (await printed('apply', '--help')).split('\nOperations')[1].split('\n\n')[0].split('\n').slice(1)
    expect(listed.map((line) => line.trim().split(':')[0])).toEqual(OPS.map(({ op }) => op))
    for (const line of listed) {
      expect(line.length, line).toBeLessThanOrEqual(190)
      expect(line, 'a bracket is left open').toMatch(/^[^()]*(\([^()]*\)[^()]*)*$/)
      expect(line, 'no line says how the page calls it').not.toMatch(/ in the app| pane /)
      expect(line, 'a line says what the operation does').toMatch(/^ {2}\w+: \S.*[^.:;,]$/)
    }
  })

  it('has the rules that every batch needs', async () => {
    const help = await printed('apply', '--help')
    for (const rule of OPS_RULES.slice(0, 7)) expect(help).toContain(`  - ${rule}`)
  })

  it('names the words that give one operation and every operation whole', async () => {
    const help = await printed('apply', '--help')
    expect(help).toContain('superglass apply --help addShape')
    expect(help).toContain('superglass apply --help all')
  })
})

describe('apply --help all', () => {
  it('has every rule and every operation with its fields and an example', async () => {
    const whole = await printed('apply', '--help', 'all')
    expect(whole).toContain(`\nRules\n${OPS_RULES.map((rule) => `  - ${rule}`).join('\n')}\n\nOperations (! marks a required field)\n${opsReference('  ')}\n`)
    expect(await printed('help', 'apply', 'all')).toBe(whole)
  })

  it('takes no name of an operation', () => {
    expect(OPS.map(({ op }) => op as string)).not.toContain('all')
  })
})

describe('catalogue', () => {
  const FULL = catalogue()

  it(`is ${FIRST_ANSWER_MOST} words at the most`, async () => {
    expect(words(await printed('catalogue'))).toBeLessThanOrEqual(FIRST_ANSWER_MOST)
  })

  it('has every kind, and every section with how many concepts it has and the first of them', async () => {
    const lines = (await printed('catalogue')).split('\n')
    expect(lines).toContain(`  ${FULL.kinds.map(({ kind }) => kind).join(', ')}`)
    for (const group of FULL.groups) {
      const ids = FULL.concepts.filter((concept) => concept.group === group).map(({ id }) => id)
      const line = lines.find((one) => one.startsWith(`  ${group}  `)) ?? ''
      expect(line.slice(group.length + 2).trim().split(/\s{2,}/), group).toEqual([String(ids.length), ids.slice(0, 3).join(', ')])
    }
  })

  it('names the ways to look further, and each of them answers', async () => {
    const ways = [...(await printed('catalogue')).matchAll(/^ {2}\S.* catalogue (--.*)$/gm)].map(([, options]) => [...options.matchAll(/"([^"]*)"|(\S+)/g)].map(([, quoted, bare]) => quoted ?? bare))
    expect(ways.map(([option]) => option)).toEqual(['--search', '--group', '--kinds', '--packs', '--all'])
    for (const way of ways) expect(await printed('catalogue', ...way), way.join(' ')).not.toBe('')
  })

  it('--all has a row for every concept, and leaves no room for a part', async () => {
    const all = await printed('catalogue', '--all')
    for (const { id } of FULL.concepts) expect(all).toContain(`\n  ${id} `)
    const refused = await typed('catalogue', '--all', '--group', 'Tools')
    expect([refused.code, refused.out]).toEqual([EXIT.usage, ''])
    expect(refused.err).toContain('--all prints the whole catalogue: leave --group out.')
  })
})

describe('several searches in one call', () => {
  const NONE = 'zzzzqq'

  it('are answered each under its own words, in their order, with the three best of each and how to see the rest', async () => {
    const blocks = (await printed('catalogue', '--search', 'queue', '--search', NONE, '--search', 'vector store')).split('\n\n')
    expect(blocks.map((block) => block.split('\n')[0])).toEqual(['"queue"', `"${NONE}"`, '"vector store"', expect.stringContaining('Add one with: ')])
    const alone = JSON.parse(await printed('catalogue', '--search', 'queue', '--json')) as { concepts: Array<{ id: string }> }
    const lines = blocks[0].split('\n')
    expect(lines.slice(1, 4).map((line) => line.trim().split(' ')[0])).toEqual(alone.concepts.slice(0, 3).map(({ id }) => id))
    expect(lines.at(-1)).toMatch(/^ {2}[\d,]+ more: .* catalogue --search "queue"$/)
    expect(blocks[1]).toBe(`"${NONE}"\n  Nothing in the catalogue matches any of those words.`)
  })

  it('are printed whole as JSON, each as one search alone prints it', async () => {
    const both = JSON.parse(await printed('catalogue', '--search', 'queue', '--search', 'cache', '--json')) as unknown
    const alone = await Promise.all(['queue', 'cache'].map(async (search) => ({ search, ...(JSON.parse(await printed('catalogue', '--search', search, '--json')) as object) })))
    expect(both).toEqual({ searches: alone })
  })

  it('exit with 3 only where none of them finds a thing', async () => {
    expect((await typed('catalogue', '--search', NONE, '--search', 'queue')).code).toBe(EXIT.ok)
    const none = await typed('catalogue', '--search', NONE, '--search', `${NONE}q`)
    expect(none.code).toBe(EXIT.notFound)
    expect(none.out).not.toContain('Add one with')
  })

  it('look in one section where --group names it', async () => {
    const { searches } = JSON.parse(await printed('catalogue', '--group', 'Architecture', '--search', 'queue', '--search', 'database', '--json')) as { searches: Array<{ groups: string[] }> }
    expect(searches.map(({ groups }) => groups)).toEqual([['Architecture'], ['Architecture']])
  })
})
