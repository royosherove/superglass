import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { smallFile } from '../server/packInstall/testing/laid'
import { registerBuiltInKinds } from '../src/extend/builtInKinds'
import { ADDS_SAYS, addsQuestion, askedAtInstall, standSaid } from '../src/extend/packs/addsSaid'
import { readManifest } from '../src/extend/packs/manifest'
import { NOT_ADDED_FIRST } from '../src/extend/packs/testing/potteryMembers'
import { PACK_WAY } from '../src/extend/ways'
import { NAME } from '../src/name.mjs'
import { alsoAdd } from '../src/ui/packs/installWords'

/**
 * What the pages say of the views and rules of a pack, held to the app: that a pack can bring them, that
 * `superglass pack install` asks for them and adds them, and that the window that installs packs adds them
 * only where a person ticks that.
 */
const ROOT = path.resolve(__dirname, '..')
/** A page as one line, so that a sentence is found wherever its lines break. */
const read = (page: string): string => readFileSync(path.join(ROOT, page), 'utf8').replace(/\s+/g, ' ')
const SKILL = ['extend.md', 'run-and-commands.md', 'extensions.md'].map((page) => `skills/${NAME.command}/${page}`)
/** What no page says: each was so while an install added no view and no rule. */
const OF_BEFORE = ['add none of them yet', 'adds none of them yet', 'do not come in a pack', 'A view or a rule inside a pack', 'asks once before it writes']

describe('the skill, on the views and rules of a pack', () => {
  it.each(SKILL)('%s says nowhere that a pack brings none or that its install asks one question', (page) => {
    expect(OF_BEFORE.filter((words) => read(page).includes(words))).toEqual([])
  })

  it('gives the row of the pack as the app says it, and says that views and rules have a question of their own', () => {
    expect(read(SKILL[0])).toContain(`| ${PACK_WAY.name} | ${PACK_WAY.about} |`)
    expect(read(SKILL[0])).toContain('asks before it writes, and once more for the views and rules of the pack.')
    expect(read(SKILL[1])).toContain('asks before it writes it into `packs/` of the workspace, and asks once more for the views and rules of the packs')
  })
})

describe('the pages, on the views and rules of a pack', () => {
  const [CLI, EXTENSIONS, API] = ['docs/cli.md', 'docs/extensions.md', 'docs/api.md']
  const WINDOW = '"Install packs from GitHub"'
  /** The sentences of a page that say that something adds none of the views and rules of a pack. */
  const addsNone = (page: string): string[] => read(page).split(/(?<=[.:]) /).filter((sentence) => /adds none of them/.test(sentence))

  it.each([CLI, EXTENSIONS, API])('%s says nowhere that a pack brings none, and says that a check adds none, never an install or the window', (page) => {
    expect(OF_BEFORE.filter((words) => read(page).includes(words))).toEqual([])
    expect(addsNone(page).filter((sentence) => !sentence.includes('a check'))).toEqual([])
  })

  it.each([
    [EXTENSIONS, 'It is never ticked for you.'],
    [API, `${WINDOW} adds them where a person ticks that`],
  ])('%s says that the command asks about them, and that the window adds them where a person ticks that', (page, ticked) => {
    expect(read(page)).toContain(`\`${NAME.command} pack install\``)
    expect(read(page)).toContain(ticked)
  })

  it('the page of the extensions names the tick of the window as it reads there', () => {
    expect(read(EXTENSIONS)).toContain(`"${alsoAdd(2).replace(' (2)', '')}"`)
  })

  it('the page of the extensions gives what the second question says of each to the letter', () => {
    for (const says of [ADDS_SAYS.add, ADDS_SAYS.change, ADDS_SAYS.left]) expect(read(EXTENSIONS)).toContain(`\`${says}\``)
  })

  it('the page of the command gives the first words of a view or a rule at a check to the letter', () => {
    expect(read(CLI)).toContain(`\`${NOT_ADDED_FIRST}\``)
  })

  it('the page of the command gives the count of a check, and what the question says of a pack that is installed already, to the letter', () => {
    registerBuiltInKinds()
    const [count] = askedAtInstall(['view', 'rule']).split(/(?<=\.) /)
    expect(read(CLI)).toContain(`\`Views and rules: ${count}\`, and that an install asks before it adds them.`)
    const view = { id: 'x-firings', kind: 'view', name: 'Firings', does: 'add' } as const
    expect(read(CLI)).toContain(addsQuestion([view], 0).replace(/\s+/g, ' '))
    expect(read(CLI)).toContain(`\`${standSaid(['my-pack'])}\``)
  })

  it.each([EXTENSIONS, API])('%s says that a change is refused with 409 where what stood cannot be kept', (page) => {
    expect(read(page)).toMatch(/refused \(`409` over HTTP\) and nothing is changed\.|refused with `409`, and nothing is changed, where what stood before cannot be kept\./)
  })

  it('the page of the API gives what a pack is told that says views or rules under brings to the letter', () => {
    const said = readManifest(smallFile('Print shop', 'icons', 'views', 'rules'))
    expect(said.ok && said.said.left.map((sentence) => read(API).includes(`\`${sentence}\``))).toEqual([true])
  })
})
