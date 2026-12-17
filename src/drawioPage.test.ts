import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { COMMANDS } from '../cli/run'
import { fileCommands } from './commands/defs/file'
import { formatChord, keyWord } from './commands/registry'
import { NAME } from './name.mjs'

/** The page that says the ways a draw.io file opens, from the root of the repository. */
const PAGE = 'docs/draw-io.md'

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

/** A text on one line, so that a sentence is found however it is wrapped. */
const onOneLine = (text: string): string => text.replace(/\s+/g, ' ')

/** The bullets of a page, each with the lines that carry it on. */
const bulletsOf = (page: string): string[] => page.match(/^- .*(?:\n {2}.*)*/gm) ?? []

/** The command that opens a diagram from a file, as the app declares it. */
const open = fileCommands().find((command) => command.id === 'file.open')

/** An option of `new` as it is typed: a name that the command does not take fails here. */
function optionOfNew(name: string): string {
  expect(Object.keys(COMMANDS.find((command) => command.name === 'new')?.options ?? {})).toContain(name)
  return `--${name}`
}

/** A shortcut as a page writes it the first time: the Windows keys, then the Mac's in a bracket. */
const onBoth = (keys: string): string => `${formatChord(keys, 'other')} (${keys.replace('Mod', keyWord('Mod', 'mac'))} on a Mac)`

/** How a heading is addressed in a link: small letters, blanks as hyphens, no other marks. */
const anchorOf = (heading: string): string => heading.toLowerCase().replace(/[^a-z0-9 -]/g, '').replaceAll(' ', '-')

describe('the pages that say how a draw.io file opens', () => {
  it('README.md says in one bullet the four ways a draw.io file opens and links the page', () => {
    const readme = read('README.md')
    const named = bulletsOf(readme).filter((bullet) => /draw\.?io/i.test(bullet))
    expect(named).toHaveLength(1)
    expect(readme.replace(named[0], '')).not.toMatch(/draw\.?io/i)
    const features = readme.slice(readme.indexOf('\n## Features\n')).split('\n## ')[1]
    expect(features).toContain(named[0])
    const bullet = onOneLine(named[0])
    expect(bullet).toContain(`choose "${open?.title}" in the ${open?.group} menu`)
    expect(bullet).toContain('drop the file on the drawing')
    expect(bullet).toContain(`\`${NAME.command} new ${optionOfNew('from-drawio')}\``)
    expect(bullet).toContain(`(${PAGE})`)
    expect(existsSync(new URL(`../${PAGE}`, import.meta.url))).toBe(true)
  })

  it('docs/draw-io.md names each way as the app, the command line and the tool name it', () => {
    const page = onOneLine(read(PAGE))
    expect(page).toContain(`- **${open?.group} menu**: choose "${open?.title}"`)
    expect(page).toContain(`or press ${onBoth(open?.keys?.[0] ?? '')}`)
    expect(page).toContain('- **Drop**: drop the file on the drawing.')
    expect(page).toContain(`\`${NAME.command} new ${optionOfNew('from-drawio')} plan.drawio\`. Add \`${optionOfNew('dry-run')}\``)
    const links = [...page.matchAll(/\]\(([^)#]+)(?:#([^)]+))?\)/g)].map(([, file, anchor]) => ({ file: new URL(file, new URL(`../${PAGE}`, import.meta.url)), anchor }))
    expect(links.length).toBeGreaterThan(0)
    for (const { file, anchor } of links) {
      expect(existsSync(file), file.pathname).toBe(true)
      if (anchor !== undefined) expect(readFileSync(file, 'utf8').match(/^#+ .*$/gm)?.map((heading) => anchorOf(heading.replace(/^#+ /, '')))).toContain(anchor)
    }
  })

  it('a release carries the page that the README links', () => {
    const { files } = JSON.parse(read('package.json')) as { files: string[] }
    expect(files).toContain(PAGE)
  })
})
