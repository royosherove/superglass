import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import type { Io } from './io'
import { packageRoot, skillDir } from './paths'
import { run } from './run'

/** `superglass skill show`: a page of the agent skill, printed by its name out of the list of its pages. */

async function typed(...args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: () => undefined,
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: '/opt/nowhere',
    home: '/opt/nowhere/home',
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const pageFile = (file: string): Promise<string> => readFile(path.join(skillDir(), file), 'utf8')
/** The pages as they lie at the top of the skill's folder. */
const files = (await readdir(skillDir())).filter((file) => file.endsWith('.md'))

describe('skill show', () => {
  it('prints SKILL.md when no page is named', async () => {
    const shown = await typed('skill', 'show')
    expect(shown).toEqual({ code: EXIT.ok, out: (await pageFile('SKILL.md')).replace(/\n$/, ''), err: '' })
  })

  it.each(files)('prints %s by its name, with and without its ending', async (file) => {
    const text = (await pageFile(file)).replace(/\n$/, '')
    expect((await typed('skill', 'show', file.replace(/\.md$/, ''))).out).toBe(text)
    expect((await typed('skill', 'show', file)).out).toBe(text)
  })

  it('gives the page, its file and its text as JSON', async () => {
    expect(JSON.parse((await typed('skill', 'show', 'embed', '--json')).out)).toEqual({ page: 'embed', file: 'embed.md', text: await pageFile('embed.md') })
  })

  it.each(['../connect', '../../docs/cli', '../../docs/cli.md', './SKILL', 'examples/software-factory', 'examples', path.join(packageRoot(), 'README.md'), 'LOCAL', '.md', '', 'constructor'])('has no page called "%s", and names the pages there are', async (word) => {
    const shown = await typed('skill', 'show', word)
    expect(shown.code).toBe(EXIT.notFound)
    expect(shown.out).toBe('')
    expect(shown.err).toContain('The skill has no page called ')
    expect(shown.err).toContain('Pages: SKILL, ')
    for (const file of files) expect(shown.err).toContain(file.replace(/\.md$/, ''))
  })

  it('offers the page whose name is near', async () => {
    expect((await typed('skill', 'show', 'referense')).err).toContain('Did you mean "reference"?')
  })

  it('takes one page and no option of install, and the other two verbs take no page', async () => {
    for (const line of [['show', 'embed', '--force'], ['show', '--target', 'kiro'], ['path', 'embed'], ['install', 'embed']]) {
      const refused = await typed('skill', ...line)
      expect([line, refused.code, refused.out]).toEqual([line, EXIT.usage, ''])
    }
  })

  it('stands in the help of skill and in docs/cli.md', async () => {
    const line = 'superglass skill show [<page>]'
    expect((await typed('skill', '--help')).out).toContain(line)
    expect(await readFile(path.join(packageRoot(), 'docs', 'cli.md'), 'utf8')).toContain(`\`${line}\``)
  })
})
