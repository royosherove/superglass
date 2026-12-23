import { afterEach, describe, expect, it } from 'vitest'
import { CLASSIC_THEME, shapeThemes } from '../../art'
import { readManifest } from '../../extend/packs/manifest'
import { CONCEPT_GROUPS, CONCEPTS, SHIPPED_PACKS } from '../../model/defaults'
import type { ConceptSpec } from '../../model/defaults'
import { PACKS_OFF_THE_BAR } from '../../testing/makerPacks'
import { keepLaidPacks } from '../myShapes/packsLaid'
import { AWS_SECTION } from './aws'
import { BASIC_SHAPES, factoryFamilies } from './families'
import { RECENT_SECTION } from './library'
import { packSentence, packSentenceWithCount } from './packSays'
import { barPacks, CLOUD_AREA, cloudMakerPacks, heardAsDoor, installedPackGroups, installedSection, isGeneralPack, makerAlone, OPENS, packGroups, packOfConcept, shownBeforeUse } from './packGroups'

/** The packs that ship shapes, as the Library lists them: each under its name, from A to Z. */
const NAMES = [
  'Abstract bindings',
  'Access and safety',
  'Agent processes',
  'Agents',
  'Architecture',
  'Azure services',
  'C4 model',
  'Channels',
  'CI/CD',
  'Cloud',
  'Cloudflare services',
  'Context',
  'Data platforms',
  'Decisions',
  'Environments',
  'Extensions',
  'Files and programs',
  'Flow',
  'Google Cloud services',
  'Harnesses',
  'Incident response',
  'Kiro',
  'Models',
  'Network',
  'Open Factory Spec',
  'People',
  'Strands',
  'Tests',
  'Threat modelling',
  'Tools',
  'Triggers',
  'Work and code',
  'Workflows',
]

const letters = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '')
/** The folders that are named by a short name, of a maker's cloud or of what the pack holds: the pack's name begins with the words that the short name stands for. */
const STANDS_FOR: Record<string, string> = { gcp: 'Google Cloud', programs: 'Files and programs' }

describe('the packs as the Library groups them', () => {
  const packs = packGroups()

  it('are the packs that ship shapes, from A to Z by their names, capitals and marks not counted: “C4 model” before “Channels”, “CI/CD” after it', () => {
    expect(packs.map((pack) => pack.group)).toEqual(NAMES)
  })

  it('say the folder of each pack and its own sentence', () => {
    expect(packs.map((pack) => pack.pack)).toEqual([
      'abstract', 'access-and-safety', 'agent-processes', 'agents', 'architecture', 'azure', 'c4', 'channels', 'ci-cd', 'cloud', 'cloudflare', 'context', 'data-platforms', 'decisions',
      'environments', 'extensions', 'programs', 'flow', 'gcp', 'harnesses', 'incident', 'kiro', 'models', 'network', 'open-factory', 'people', 'strands', 'tests', 'threat', 'tools', 'triggers', 'work-and-code',
      'workflows',
    ])
    for (const pack of packs) expect(pack.about.trim(), pack.group).not.toBe('')
    expect(packs.find((pack) => pack.pack === 'c4')?.about).toBe('The C4 model as shapes, from a person and a software system down to a component, with a boundary and deployment nodes.')
  })

  it('hold every shape of the catalogue once, the shapes of a pack in the catalogue’s order, and no pack is empty', () => {
    const held = packs.flatMap((pack) => pack.concepts.map((concept) => concept.id))
    expect([...held].sort()).toEqual(CONCEPTS.map((concept) => concept.id).sort())
    for (const pack of packs) {
      const own = new Set(pack.concepts.map((concept) => concept.id))
      expect(pack.concepts, pack.group).toEqual(CONCEPTS.filter((concept) => own.has(concept.id)))
    }
    for (const pack of packs) expect(pack.concepts.length, pack.group).toBeGreaterThan(0)
  })

  it('have names that begin with the letters of their folders, or with the words that a folder’s short name stands for, and none that another section of the Library has', () => {
    for (const pack of packs) expect(letters(pack.group).startsWith(letters(STANDS_FOR[pack.pack] ?? pack.pack)), pack.group).toBe(true)
    expect(new Set(packs.map((pack) => pack.group)).size).toBe(packs.length)
    for (const taken of [RECENT_SECTION, AWS_SECTION, BASIC_SHAPES]) expect(NAMES).not.toContain(taken)
  })

  it('begin with a shape that is no zone wherever a pack has one', () => {
    for (const pack of packs) {
      if (pack.concepts.some((concept) => concept.kind !== 'zone')) expect(pack.concepts[0].kind, pack.group).not.toBe('zone')
    }
  })

  it('know the pack of a shape by its name, and of nothing else', () => {
    expect(packOfConcept('kiro-ide')).toBe('Kiro')
    expect(packOfConcept('strands-factory')).toBe('Strands')
    expect(packOfConcept('c4-person')).toBe('C4 model')
    expect(packOfConcept('open-factory-stage')).toBe('Open Factory Spec')
    expect(packOfConcept('cloud-region')).toBe('Cloud')
    expect(packOfConcept('abstract-definition')).toBe('Abstract bindings')
    expect(packOfConcept('claude-code')).toBe('Harnesses')
    for (const concept of CONCEPTS) expect(NAMES, concept.id).toContain(packOfConcept(concept.id))
    for (const none of ['aws-lambda', 'no-such-shape', '', null, undefined]) expect(packOfConcept(none), String(none)).toBeNull()
  })

  it('count as general the pack named Flow and the pack named Architecture, and no other', () => {
    expect(NAMES.filter(isGeneralPack)).toEqual(['Architecture', 'Flow'])
  })
})

describe('the packs on the left bar', () => {
  const bar = barPacks()
  const NO_CATEGORY = ['Kiro', 'Strands', 'C4 model', 'Open Factory Spec', 'Abstract bindings']
  const concept = (id: string) => CONCEPTS.find((one) => one.id === id)!

  it('are every pack but the two general ones, the pack of zones alone and each pack that says it stays off, 22: a pack named as a category where the category’s button stands, Kiro and Strands after Harnesses, “C4 model”, “Open Factory Spec” and “Abstract bindings” last', () => {
    expect(bar.map((pack) => pack.group)).toEqual([
      'Agents', 'Agent processes', 'People', 'Channels', 'Triggers', 'Workflows', 'Harnesses', 'Kiro', 'Strands', 'Models', 'Decisions',
      'Context', 'Extensions', 'Tools', 'Work and code', 'CI/CD', 'Tests', 'Environments', 'Access and safety', 'C4 model', 'Open Factory Spec',
      'Abstract bindings',
    ])
    // The buttons of the categories keep the places they have by category.
    expect(bar.map((pack) => pack.group).filter((name) => !NO_CATEGORY.includes(name))).toEqual(factoryFamilies().map((family) => family.group))
    expect(bar.map((pack) => pack.group).sort()).toEqual(NAMES.filter((name) => !isGeneralPack(name) && name !== 'Cloud' && name !== 'Network' && name !== 'Files and programs' && name !== 'Data platforms' && name !== 'Threat modelling' && name !== 'Incident response' && !PACKS_OFF_THE_BAR.some((pack) => pack.name === name)).sort())
  })

  it('leave out a pack that holds zones alone, which go round shapes that stand already: “Cloud”', () => {
    const zonesAlone = packGroups().filter((pack) => pack.concepts.every((one) => one.kind === 'zone'))
    expect(zonesAlone.map((pack) => pack.group)).toEqual(['Cloud'])
    expect(bar.map((pack) => pack.group)).not.toContain('Cloud')
  })

  it('put a pack that holds zones alone on the bar once it is ticked: “Cloud” after “Open Factory Spec”, before “Abstract bindings”, showing Cloud account in every icon set', () => {
    const ticked = barPacks({ cloud: true })
    expect(ticked.map((pack) => pack.group)).toEqual(bar.flatMap((pack) => (pack.group === 'Abstract bindings' ? ['Cloud', pack.group] : [pack.group])))
    expect(ticked.map((pack) => pack.group).slice(-3)).toEqual(['Open Factory Spec', 'Cloud', 'Abstract bindings'])
    for (const theme of shapeThemes()) expect(shownBeforeUse(ticked, theme.id).get('Cloud'), theme.id).toBe('cloud-account')
  })

  it('leave out each pack whose small file says that it stays off the bar: “Network”, “Files and programs”, “Data platforms”, “Threat modelling”, “Incident response” and the packs of the cloud makers', () => {
    expect(SHIPPED_PACKS.filter((pack) => pack.bar !== undefined).map((pack) => pack.id).sort()).toEqual([...PACKS_OFF_THE_BAR.map((pack) => pack.folder), 'network', 'programs', 'data-platforms', 'threat', 'incident'].sort())
    for (const [folder, name] of [['network', 'Network'], ['programs', 'Files and programs'], ['data-platforms', 'Data platforms']]) {
      expect(SHIPPED_PACKS.find((pack) => pack.id === folder)?.bar, folder).toBe(false)
      expect(bar.map((one) => one.group)).not.toContain(name)
    }
    for (const { folder, name } of PACKS_OFF_THE_BAR) {
      const pack = SHIPPED_PACKS.find((one) => one.id === folder)
      expect(pack?.bar, folder).toBe(false)
      expect(pack?.shapes.filter((shape) => shape.kind === 'zone'), folder).toEqual([])
      expect(bar.map((one) => one.group)).not.toContain(name)
    }
  })

  it('put a pack that says it stays off on the bar once it is ticked: after “Abstract bindings”, beside the other packs whose first shape is of Architecture, showing its first shape in every icon set; ticked together they stand last in one order', () => {
    for (const { folder, name, first } of PACKS_OFF_THE_BAR) {
      const ticked = barPacks({ [folder]: true })
      expect(ticked.map((pack) => pack.group), folder).toEqual([...bar.map((pack) => pack.group), name])
      for (const theme of shapeThemes()) expect(shownBeforeUse(ticked, theme.id).get(name), `${name} in ${theme.id}`).toBe(first)
    }
    const together = barPacks(Object.fromEntries(PACKS_OFF_THE_BAR.map((pack) => [pack.folder, true])))
    expect(together.map((pack) => pack.group)).toEqual([...bar.map((pack) => pack.group), ...PACKS_OFF_THE_BAR.map((pack) => pack.name)])
    for (const theme of shapeThemes()) for (const { name, first } of PACKS_OFF_THE_BAR) expect(shownBeforeUse(together, theme.id).get(name), `${name} in ${theme.id}`).toBe(first)
  })

  it('leave out a pack whose small file says that it stays off the bar, and put it on the bar once it is ticked', () => {
    const kiro = SHIPPED_PACKS.find((pack) => pack.id === 'kiro')!
    expect(bar.map((pack) => pack.group)).toContain('Kiro')
    kiro.bar = false
    try {
      expect(barPacks().map((pack) => pack.group)).toEqual(bar.map((pack) => pack.group).filter((name) => name !== 'Kiro'))
      expect(barPacks({ kiro: true }).map((pack) => pack.group)).toEqual(bar.map((pack) => pack.group))
    } finally {
      delete kiro.bar
    }
    expect(barPacks()).toEqual(bar)
  })

  it('take a pack’s tick only from the object’s own entries: a folder that only its prototype names changes nothing', () => {
    const inherited: Record<string, boolean> = Object.create({ agents: false, flow: true })
    expect(barPacks(inherited)).toEqual(bar)
    inherited.flow = true
    expect(barPacks(inherited).map((pack) => pack.group)).toContain('Flow')
  })

  it('show, before any use, the first shape of a pack named as a category, in every icon set: what its family shows by category, but for Harnesses, whose family leads with a shape of Kiro', () => {
    const families = factoryFamilies()
    expect(families.map((family) => family.group).sort()).toEqual(bar.map((pack) => pack.group).filter((name) => !NO_CATEGORY.includes(name)).sort())
    for (const theme of shapeThemes()) {
      const shown = shownBeforeUse(bar, theme.id)
      for (const pack of bar.filter((one) => !NO_CATEGORY.includes(one.group))) expect(shown.get(pack.group), `${theme.id}: ${pack.group}`).toBe(pack.concepts[0].id)
    }
    const ofFamilies = Object.fromEntries(families.map((family) => [family.group, family.concepts[0].id]))
    const ofPacks = Object.fromEntries(bar.filter((pack) => !NO_CATEGORY.includes(pack.group)).map((pack) => [pack.group, pack.concepts[0].id]))
    expect(ofPacks).toEqual({ ...ofFamilies, Harnesses: 'claude-code' })
    expect([ofFamilies.Harnesses, packOfConcept(ofFamilies.Harnesses)]).toEqual(['kiro-ide', 'Kiro'])
  })

  it('show for a pack that is no category its first shape that draws like no other icon: in every icon set the first shape of each of the five', () => {
    const shown = (themeId: string) => NO_CATEGORY.map((name) => shownBeforeUse(bar, themeId).get(name))
    for (const theme of shapeThemes()) {
      expect(shown(theme.id), theme.id).toEqual(['kiro-ide', 'strands-factory', 'c4-person', 'open-factory-configuration', 'abstract-definition'])
    }
  })

  it('give way to a category that stands after a pack as to one before it, and to a pack before it; a pack with no other shape keeps its first', () => {
    // In Classic shapes Service and the C4 software system are both a rounded box in one blue.
    const alike = [concept('c4-software-system'), concept('kiro-ide'), concept('strands-factory')]
    const packs = [
      { group: 'One', concepts: alike },
      { group: 'Two', concepts: alike },
      { group: 'Architecture', concepts: [concept('service')] },
      { group: 'Three', concepts: [concept('c4-software-system')] },
    ]
    expect([...shownBeforeUse(packs, CLASSIC_THEME)]).toEqual([
      ['One', 'kiro-ide'],
      ['Two', 'strands-factory'],
      ['Architecture', 'service'],
      ['Three', 'c4-software-system'],
    ])
  })
})

describe('the packs of cloud makers’ services, which the Library lists last', () => {
  it('are the packs whose small file says that they stay off the left bar and says a notice, in the order in which they join it, each with its shapes in the catalogue’s order', () => {
    const makers = cloudMakerPacks()
    expect(makers.map((pack) => [pack.pack, pack.group])).toEqual(PACKS_OFF_THE_BAR.map((pack) => [pack.folder, pack.name]))
    expect(makers.length).toBeGreaterThan(0)
    for (const maker of makers) expect(maker, maker.group).toEqual(packGroups().find((pack) => pack.pack === maker.pack))
    expect(barPacks(Object.fromEntries(makers.map((pack) => [pack.pack, true]))).slice(-makers.length)).toEqual(makers)
  })

  it('gain a pack the moment its small file says so, where it would join the bar, and lose it again', () => {
    const before = cloudMakerPacks().map((pack) => pack.group)
    const kiro = SHIPPED_PACKS.find((pack) => pack.id === 'kiro')!
    kiro.bar = false
    kiro.notice = 'The names in this pack are their owner\'s.'
    try {
      expect(cloudMakerPacks().map((pack) => pack.group)).toEqual(['Kiro', ...before])
    } finally {
      delete kiro.bar
      delete kiro.notice
    }
    expect(cloudMakerPacks().map((pack) => pack.group)).toEqual(before)
  })

  it('hold only packs that come with the app: in the small file of a pack that a person installed "bar" is a property the app does not know, and nothing is taken of it', () => {
    const read = readManifest(JSON.stringify({ format: 'superglass-pack', version: 1, name: 'Hello pack', about: 'Three pictures to try a pack with.', release: '1.0.0', brings: { icons: { contract: 1 } }, bar: false }))
    if (!read.ok) throw new Error(read.faults.join(' '))
    expect([Object.keys(read.said).includes('bar'), read.said.left]).toEqual([false, ['Ignored the unknown property "bar".']])
    const shipped = SHIPPED_PACKS.map((pack) => pack.id)
    for (const maker of cloudMakerPacks()) expect(shipped, maker.group).toContain(maker.pack)
  })
})

describe('the word that a row of the area of cloud makers draws for a pack', () => {
  it('is the maker alone, the pack’s name less its last word “services”; a name that ends otherwise is given whole', () => {
    for (const { name } of PACKS_OFF_THE_BAR) expect(`${makerAlone(name)} services`, name).toBe(name)
    expect(makerAlone('Two words services')).toBe('Two words')
    for (const whole of ['Kiro', 'Services', 'Self-services', 'Cloud services of a maker']) expect(makerAlone(whole)).toBe(whole)
  })

  it('says of a row that opens a list of its own what a screen reader hears before the press: the row’s name, its count, and that it opens its own list; the mark that ends such a row’s drawn name is the one character of three dots', () => {
    expect([heardAsDoor('Any services', 345), heardAsDoor('Any services', 0)]).toEqual(['Any services 345, opens its own list', 'Any services 0, opens its own list'])
    expect([OPENS, OPENS.length]).toEqual([String.fromCodePoint(0x2026), 1])
  })

  it('tells each cloud maker’s pack from every other name of the Library: each pack’s name ends “services”, no short word is empty, no two are alike, and none is the name of another pack, of a category, of “AWS” or of another section', () => {
    const makers = cloudMakerPacks().map((pack) => pack.group)
    const short = makers.map(makerAlone)
    expect(makers.filter((name) => !name.endsWith(' services'))).toEqual([])
    expect(short.filter((word) => word.trim() === '')).toEqual([])
    expect(new Set(short).size).toBe(short.length)
    const others = [...packGroups().map((pack) => pack.group), ...CONCEPT_GROUPS, AWS_SECTION, RECENT_SECTION, BASIC_SHAPES]
    expect(short.filter((word) => others.includes(word))).toEqual([])
  })
})

describe('the packs that a person installed, as groups of the Library', () => {
  const shape = (id: string): ConceptSpec => ({ id, name: id, group: 'Tools', kind: 'box', label: id, hint: '' })
  const laid = (folder: string, name: string) => ({ folder, name, shapes: [shape(`x-${folder}.one`)] })

  afterEach(() => keepLaidPacks([]))

  it('are none while no pack brought a shape', () => {
    expect(installedPackGroups()).toEqual([])
  })

  it('stand from A to Z by the name shown, capitals and marks not counted, each told by its folder and with its shapes as they were laid', () => {
    keepLaidPacks([laid('zeta', 'zeta'), laid('b', '“Beta”'), laid('a', 'alpha')])
    expect(installedPackGroups().map(({ group, section, concepts }) => [group, section, concepts.map((concept) => concept.id)])).toEqual([
      ['alpha', 'packs/a', ['x-a.one']],
      ['“Beta”', 'packs/b', ['x-b.one']],
      ['zeta', 'packs/zeta', ['x-zeta.one']],
    ])
  })

  it('hand on the sentence of a pack that says one, under a name that no sentence of the app goes by: what says the sentence of a pack of the app says nothing of an installed pack', () => {
    keepLaidPacks([{ ...laid('a', 'alpha'), about: 'A first pack to copy.' }, laid('b', 'beta')])
    const [alpha, beta] = installedPackGroups()
    expect([alpha.sentence, 'sentence' in beta]).toEqual(['A first pack to copy.', false])
    expect([packSentence(alpha), packSentenceWithCount(alpha)]).toEqual([undefined, undefined])
  })

  it('leave the packs of the app as they were: the Library’s, the left bar’s and the cloud makers’ name no installed pack, whatever it is called', () => {
    const before = [packGroups(), barPacks(), cloudMakerPacks()]
    keepLaidPacks([laid('aws', 'AWS'), laid('kiro', 'Kiro'), laid('azure', 'Azure services')])
    expect([packGroups(), barPacks(), cloudMakerPacks()]).toEqual(before)
    expect(packOfConcept('x-kiro.one')).toBeNull()
  })

  it('are told by a key that no section, no area and no pack of the app has', () => {
    const ofTheApp = [...packGroups().map((pack) => pack.group), ...CONCEPT_GROUPS, RECENT_SECTION, AWS_SECTION, CLOUD_AREA]
    expect(ofTheApp.filter((title) => title.startsWith(installedSection('')))).toEqual([])
  })
})
