import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { REFERENCE_PAGE, REFERENCE_PARTS } from '../mcp/skillPages'
import { OP_NAMES } from '../src/api'
import { TECH } from '../src/name.mjs'
import { packageRoot, skillDir } from './paths'
import { installSkill } from './skill'
import { skillThere } from './skillFiles'

/**
 * The reference of the skill in pages by what an agent wants to do: each short enough to be read whole, each named
 * by the index, no line in two of them, and every address of a page in the skill and in docs an address that stands.
 */

/** The most bytes of a page that a program shows an agent whole. */
const READ_WHOLE = 25_000
/** The page that every agent loads, which has a bound of its own (cli/skillBigJob.test.ts). */
const FIRST_PAGE = 'SKILL.md'

const pages = readdirSync(skillDir()).filter((file) => file.endsWith('.md'))
const textOf = (page: string): string => readFileSync(path.join(skillDir(), page), 'utf8')
const parts = REFERENCE_PARTS.map(([file]) => file)
const index = textOf(REFERENCE_PAGE)
/** The rows of a table of the index: the page, and what stands beside it. */
const rowsUnder = (text: string): string[][] => [...text.matchAll(/^\| `([^`]+\.md)` \| (.+) \|$/gm)].map(([, page, said]) => [page, said])
const [open, operations] = index.split('\n## Which page has an operation\n')

describe('the reference of the skill, in pages', () => {
  it('has no page that is too long to be read whole, and an index of one screen', () => {
    const long = pages.filter((page) => page !== FIRST_PAGE && Buffer.byteLength(textOf(page)) >= READ_WHOLE)
    expect(long).toEqual([])
    expect(Buffer.byteLength(index)).toBeLessThan(5000)
  })

  it('names each page once in its index, and each page begins with its title and a sentence', () => {
    expect(rowsUnder(open).map(([page]) => page)).toEqual(parts)
    expect(parts.filter((page) => !pages.includes(page))).toEqual([])
    for (const page of parts) expect(textOf(page), page).toMatch(/^# \S.*\n\n[A-Z]/)
  })

  it('says of each operation the one page that has its fields', () => {
    const listed = rowsUnder(operations).flatMap(([page, said]) => [...said.matchAll(/`([A-Za-z]+)`/g)].map(([, op]) => ({ op, page })))
    expect(listed.map(({ op }) => op).sort()).toEqual([...OP_NAMES].sort())
    for (const { op, page } of listed) {
      expect(textOf(page), `${page} has ${op}`).toContain(`\`${op}\``)
      const rows = parts.filter((part) => textOf(part).includes(`\n| \`${op}\` |`))
      if (rows.length > 0) expect(rows, op).toEqual([page])
    }
  })

  it('has no long line in two pages', () => {
    const seen = new Map<string, string[]>()
    for (const page of parts) {
      for (const line of new Set(textOf(page).split('\n').filter((one) => one.length > 80 && !one.startsWith('`!` marks')))) seen.set(line, [...(seen.get(line) ?? []), page])
    }
    expect([...seen].filter(([, where]) => where.length > 1)).toEqual([])
  })

  it('is led to by addresses that stand: every page that the skill or docs names, and the heading or the bold words beside it', () => {
    const docs = ['api.md', 'cli.md', 'mcp.md'].map((page) => readFileSync(path.join(packageRoot(), 'docs', page), 'utf8'))
    const lost: string[] = []
    const named = new Set([...parts, REFERENCE_PAGE])
    for (const text of [...pages.map(textOf), ...docs]) {
      for (const [, page, heading] of text.replace(/\s+/g, ' ').matchAll(/`(?:skills\/superglass\/)?([a-z-]+\.md)`(?:, (?:under )?"([^"]+)")?/g)) {
        if (heading && named.has(page) && !textOf(page).split('\n').some((line) => /^(?:#+ |(?:- )?\*\*)/.test(line) && line.replace(/^(?:#+ |(?:- )?\*\*)/, '').startsWith(heading))) lost.push(`${page}, "${heading}"`)
      }
    }
    for (const page of pages) for (const [, to] of textOf(page).matchAll(/\]\(([a-z-]+\.md)(?:#[^)]*)?\)/g)) if (!pages.includes(to)) lost.push(`${page} to ${to}`)
    expect(lost).toEqual([])
  })
})

describe('a copy of the skill that an earlier build installed', () => {
  let root: string

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'skill-parts-'))
  })

  afterAll(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('is brought up to date with every page, and keeps no old text of what moved', async () => {
    const dir = path.join(root, TECH.skill.written)
    await mkdir(dir)
    await writeFile(path.join(dir, FIRST_PAGE), textOf(FIRST_PAGE))
    const longAgo = 'A line of the one long page.'
    for (const page of [REFERENCE_PAGE, 'factories.md']) await writeFile(path.join(dir, page), `# One long page\n\n${`${longAgo}\n`.repeat(5000)}`)
    expect(await skillThere(skillDir(), dir)).toEqual({ is: 'changed' })
    await installSkill(skillDir(), dir, true)
    expect(await skillThere(skillDir(), dir)).toEqual({ is: 'current' })
    for (const page of pages) expect(await readFile(path.join(dir, page), 'utf8'), page).toBe(textOf(page))
    expect(readdirSync(dir).filter((file) => file.endsWith('.md')).filter((file) => readFileSync(path.join(dir, file), 'utf8').includes(longAgo))).toEqual([])
  })
})
