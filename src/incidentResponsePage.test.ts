import { describe, expect, it } from 'vitest'
import { COMMANDS } from '../cli/run'
import { factoryCommands } from './commands/defs/factory'
import { fileCommands } from './commands/defs/file'
import { FIND_A_COMMAND, helpCommands } from './commands/defs/help'
import { viewCommands } from './commands/defs/view'
import type { CommandDef } from './commands/meta'
import { formatChord, type HeldKey, keyWord } from './commands/registry'
import { bulletOf, bulletsInTheRepository } from './embed/build/pageOfNotices'
import { OF_OTHERS_IN_THE_REPOSITORY, othersInside } from './embed/build/viewerNotices'
import { PLAY_KEY } from './factory/words/playKey'
import { factsFor } from './model/factory'
import { NAME } from './name.mjs'
import { CATEGORIES } from './samples/categories'
import { loadSample, SAMPLES } from './samples/index'
import { SOURCE as OF_THE_INSIDER } from './samples/response/insider'
import { SOURCE as OF_THE_RANSOMWARE } from './samples/response/ransomware'
import { SOURCE as OF_THE_STOLEN_KEY } from './samples/response/stolenKey'
import { deadLinksOf, isThere, onOneLine, partUnder, read, tableRowsOf } from './testing/pages'
import { INCIDENT, kindsSaid, STRIDE, STRIDE_MARK } from './threats/stride'
import { ADD_TITLE } from './ui/decisions/words'
import { SAVE_TITLE } from './ui/deliver/words'
import { FACTORY_VIEW_INFO } from './ui/factory/views'
import { GROUP, groupCommands } from './ui/groups/commands'
import { SET_STATE } from './ui/setState/stateMenuWords'

/** The page for people on incident response, from the root of the repository. */
const PAGE = 'docs/incident-response.md'
/** The page as the index of docs/ links it. */
const FROM_DOCS = PAGE.replace('docs/', '')
/** The page before it, in the table of the index. */
const PAGE_BEFORE = 'linked-diagrams.md'

/** The most lines the page has, and the most letters of one line. */
const MOST_LINES = 80
const MOST_LETTERS = 110

/** The three examples that follow a playbook, each with where its drawing says it comes from. */
const EXAMPLES = [
  { id: 'stolen-access-key', source: OF_THE_STOLEN_KEY },
  { id: 'ransomware-in-a-cloud-account', source: OF_THE_RANSOMWARE },
  { id: 'data-leaves-through-a-staff-account', source: OF_THE_INSIDER },
] as const

/** The folder of the three examples, as the page of notices names a place. */
const FOLDER_OF_THE_EXAMPLES = 'src/samples/response/'

/** The folders of the two packs that the page names. */
const PACK = 'builtin/incident'
const PACK_OF_THE_MARK = 'builtin/threat'
/** The shapes of other packs that the page names, by their files. */
const HUMAN_STEP = 'builtin/flow/shapes/human-step.json'
const DECISION = 'builtin/flow/shapes/decision.json'

/** The two kinds of step that a person does, by their ids. */
const STEPS = ['human-step', 'incident-action'] as const

/** The name that a file of a pack or of a shape holds. */
const nameIn = (file: string): string => (JSON.parse(read(file)) as { name: string }).name

/** A command as the app declares it: one that is gone fails here. */
function commandOf(commands: readonly CommandDef[], id: string): CommandDef {
  const command = commands.find((one) => one.id === id)
  expect(command, id).toBeDefined()
  return command as CommandDef
}

/** The first key of a command. */
const keyOf = (command: CommandDef): string => command.keys?.[0] ?? ''

/** The held keys in the order in which a page writes them for a Mac. */
const HELD_ON_A_MAC: readonly HeldKey[] = ['Ctrl', 'Alt', 'Shift', 'Mod']

/** A shortcut as a page writes it the first time: the Windows keys, then the Mac's in a bracket. */
function onBoth(keys: string): string {
  const parts = keys.split('+')
  const onAMac = [...HELD_ON_A_MAC.filter((held) => parts.includes(held)).map((held) => keyWord(held, 'mac')), parts.at(-1)].join('+')
  return `${formatChord(keys, 'other')} (${onAMac} on a Mac)`
}

/** The kinds of threat that an example says at its Incident, by their names as a sentence writes them. */
function kindsOf(id: string): string {
  const drawing = loadSample(id)
  if (!drawing) return ''
  return kindsSaid(drawing)
    .filter((said) => drawing.nodes[said.shape]?.concept === INCIDENT)
    .flatMap((said) => said.kinds.map((kind) => kind.name.toLowerCase()))
    .join(' and ')
}

describe('the page on incident response', () => {
  it('docs/incident-response.md is there, short, and has no dead link', () => {
    expect(isThere(PAGE)).toBe(true)
    const lines = read(PAGE).trimEnd().split('\n')
    expect(lines.length).toBeLessThanOrEqual(MOST_LINES)
    expect(lines.filter((line) => line.length > MOST_LETTERS)).toEqual([])
    expect(read(PAGE)).toMatch(/\]\([^)]+\)/)
    expect(deadLinksOf(PAGE)).toEqual([])
  })

  it('docs/README.md has one row for it, after the row of linked diagrams, in the table for people who draw, and the row names no address', () => {
    const rows = tableRowsOf(partUnder(read('docs/README.md'), 'For people who draw'))
    const at = rows.findIndex(([page]) => page === `[${FROM_DOCS}](${FROM_DOCS})`)
    expect(at).toBeGreaterThan(0)
    expect(rows[at - 1][0]).toBe(`[${PAGE_BEFORE}](${PAGE_BEFORE})`)
    expect(read('docs/README.md').split(`(${FROM_DOCS})`)).toHaveLength(2)
    expect(rows[at].join(' ')).not.toMatch(/https?:|www\.|\.com\b/)
  })

  it('names the pack, its four shapes and the shapes of the other packs as their files name them', () => {
    const page = onOneLine(read(PAGE))
    const [action, incident, evidence, phase] = ['incident-action', INCIDENT, 'incident-evidence', 'incident-phase'].map((id) => nameIn(`${PACK}/shapes/${id}.json`))
    expect(page).toContain(`The pack ${nameIn(`${PACK}/superglass-pack.json`)} has four shapes: "${incident}", "${phase}", "${action}" and "${evidence}".`)
    expect(page).toContain(`(../${PACK}/README.md)`)
    expect(page).toContain(`an "${incident}", then the "${phase}" shapes in a row`)
    expect(page).toContain(`a "${nameIn(HUMAN_STEP)}" for what a person does, a "${action}" where the step changes the system`)
    expect(page).toContain(`as an "${evidence}"`)
    expect(page).toContain(`A fork is a "${nameIn(DECISION)}"`)
    expect(page).toContain(`The "${nameIn(`${PACK_OF_THE_MARK}/shapes/${STRIDE_MARK}.json`)}" of the pack ${nameIn(`${PACK_OF_THE_MARK}/superglass-pack.json`)} says`)
    expect(page).toContain(`Grouped with an "${incident}"`)
  })

  it('names who holds a step by the row that both kinds of step offer', () => {
    const shapes = Object.values(loadSample(EXAMPLES[0].id)?.nodes ?? {})
    const holders = STEPS.map((concept) => shapes.find((shape) => shape.concept === concept)).map((step) => (step ? factsFor(step).find((fact) => fact.key === 'owner')?.label : undefined))
    expect(holders[0]).toBeDefined()
    expect(holders).toEqual([holders[0], holders[0]])
    const page = onOneLine(read(PAGE))
    expect(page).toContain(`Select a step and type who holds it in the row "${holders[0]}" of its panel`)
    expect(page).toContain(`change "${holders[0]}" in its panel`)
  })

  it('names the three examples, their tab and the kinds of each as the examples hold them, and no other example', () => {
    const page = onOneLine(read(PAGE))
    const browse = commandOf(fileCommands(), 'file.examples')
    const tab = CATEGORIES.find((category) => category.id === 'security')?.name
    expect(page).toContain(`Open "${browse.title}" in the menu ${browse.group}, or press ${onBoth(keyOf(browse))}. The tab "${tab}" has three playbooks`)
    for (const { id } of EXAMPLES) {
      const card = SAMPLES.find((sample) => sample.id === id)
      expect(card?.category, id).toBe('security')
      expect(kindsOf(id), id).toMatch(/^[a-z ]+ and [a-z ]+$/)
      expect(page, id).toContain(`- "${card?.name}", a case of ${kindsOf(id)}: `)
    }
    expect(SAMPLES.filter((sample) => page.includes(`"${sample.name}"`)).map((sample) => sample.id)).toEqual(EXAMPLES.map(({ id }) => id))
    const threeD = commandOf(viewCommands(), 'view.3d')
    expect(page).toContain(`press ${keyOf(threeD)} for the "${threeD.title}"`)
  })

  it('names the Story view, its keys, Present, and the commands of a copy as the app names them', () => {
    const page = onOneLine(read(PAGE))
    const commands = factoryCommands()
    const story = commandOf(commands, FACTORY_VIEW_INFO.story.command)
    expect(story.title).toBe(`Go to ${FACTORY_VIEW_INFO.story.name}`)
    expect(page).toContain(`press ${keyOf(story)} for the ${FACTORY_VIEW_INFO.story.name} view`)
    const play = commandOf(commands, 'run.toggle')
    expect(keyOf(play)).toBe(PLAY_KEY)
    expect(page).toContain(`${PLAY_KEY}, the key of "${play.title}", plays it`)
    const [on, back, pageOn, pageBack] = ['run.stepForward', 'run.stepBack', 'run.stepForward.page', 'run.stepBack.page'].map((id) => keyOf(commandOf(commands, id)))
    expect([pageOn, pageBack]).toEqual(['PageDown', 'PageUp'])
    expect(page).toContain(`The keys ${on} and ${back} go a step on and back, and so do Page Down and Page Up while nothing is selected.`)
    const present = commandOf(commands, 'factory.present')
    expect(page).toContain(`"${present.title}", ${keyOf(present)}, `)
    const saveAs = commandOf(fileCommands(), 'file.saveAs')
    expect(page).toContain(`"${saveAs.title}", ${onBoth(keyOf(saveAs))}`)
    const find = commandOf(helpCommands(), FIND_A_COMMAND)
    expect(page).toContain(`the list of commands, ${onBoth(keyOf(find))}`)
    expect(page).toContain(`choose "${SET_STATE}"`)
    expect(page).toContain(`choose "${ADD_TITLE}"`)
    expect(page).toContain(`"${SAVE_TITLE}"`)
    expect(page).toContain('(decisions.md)')
    expect(page).toContain('(design-document.md)')
  })

  it('says each of the six kinds by its letter, its name and its sentence, and how a mark is grouped', () => {
    const page = onOneLine(read(PAGE))
    expect(STRIDE).toHaveLength(6)
    for (const kind of STRIDE) expect(page, kind.name).toContain(`- ${kind.letter}, ${kind.name}: ${kind.means}`)
    expect(page).toContain(`There are six kinds, and their letters make the word ${STRIDE.map((kind) => kind.letter).join('')}`)
    const group = commandOf(groupCommands(), GROUP)
    expect(page).toContain(`group them: "${group.title}", ${onBoth(keyOf(group))}`)
  })

  it('names the address, the commit and the three playbooks that the three examples hold', () => {
    const page = onOneLine(read(PAGE))
    const [{ source }] = EXAMPLES
    for (const example of EXAMPLES) expect([example.source.address, example.source.commit], example.id).toEqual([source.address, source.commit])
    expect(new Set(EXAMPLES.map((example) => example.source.playbook)).size).toBe(EXAMPLES.length)
    expect(page).toContain(`${source.address} (commit ${source.commit})`)
    for (const example of EXAMPLES) expect(page, example.id).toContain(example.source.playbook)
    expect(page).not.toContain(`(https://${source.address}`)
    expect(page).not.toContain(`\`${source.address}`)
  })

  it('the page of notices names the source once, in the part on the repository, with its address, its commit and the three playbooks', () => {
    const bullets = bulletsInTheRepository(read('THIRD-PARTY-NOTICES.md'))
    const ofTheExamples = bullets.filter((bullet) => bullet.places.includes(FOLDER_OF_THE_EXAMPLES))
    expect(ofTheExamples.map((bullet) => bullet.places)).toEqual([[FOLDER_OF_THE_EXAMPLES]])
    const [{ line }] = ofTheExamples
    const [{ source }] = EXAMPLES
    expect(line).toContain(`${source.address}, commit ${source.commit}`)
    for (const example of EXAMPLES) expect(line, example.id).toContain(example.source.playbook)
    expect(read('THIRD-PARTY-NOTICES.md').split(source.address)).toHaveLength(2)
  })

  it('the table of the viewer build has one row for that bullet, inside only where a file of the folder of the examples is', () => {
    const rows = OF_OTHERS_IN_THE_REPOSITORY.filter(({ inside }) => inside.includes(FOLDER_OF_THE_EXAMPLES))
    expect(rows.map(({ inside, texts }) => ({ inside, texts }))).toEqual([{ inside: [FOLDER_OF_THE_EXAMPLES], texts: [{ bullet: true }] }])
    const bullet = bulletOf(bulletsInTheRepository(read('THIRD-PARTY-NOTICES.md')), rows[0].inside)
    expect(bullet?.line).toContain(EXAMPLES[0].source.address)
    expect(othersInside([`${FOLDER_OF_THE_EXAMPLES}made-up.ts`])).toEqual(rows)
    expect(othersInside(['src/samples/index.ts', 'src/samples/responses/made-up.ts', 'src/samples/response.ts', 'src/embed/build/noExamples.ts'])).toEqual([])
  })

  it('names commands of the command line that the command line has', () => {
    const named = [...read(PAGE).matchAll(new RegExp(`\`${NAME.command} ([a-z-]+)`, 'g'))].map(([, command]) => command)
    expect(named).toContain('threats')
    expect(named).toContain('response')
    const known = COMMANDS.map((command) => command.name)
    expect(named.filter((command) => !known.includes(command))).toEqual([])
  })
})
