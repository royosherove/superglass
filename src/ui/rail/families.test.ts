import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, packArtwork, registerShapeTheme, shapeThemes } from '../../art'
import ROBOT from '../../art/testing/robot.svg?raw'
import { BASIC_KINDS, CONCEPT_GROUPS, CONCEPTS, conceptLook, KINDS } from '../../model/defaults'
import type { ConceptSpec } from '../../model/defaults'
import {
  BASIC_SHAPES,
  basicEntries,
  basicTooltip,
  factoryFamilies,
  familiesFit,
  familyEntries,
  familyLayout,
  familyOfConcept,
  familyTooltip,
  GENERAL_GROUPS,
  IMAGE_ENTRY,
  pageStep,
  RAIL_PICTURE,
  railPictureSize,
  signatureConcept,
  signatureKind,
} from './families'
import { hasArtwork, libraryEntries, searchLibrary, sections } from './library'
import { packGroups } from './packGroups'

const concept = (id: string, group: string): ConceptSpec =>
  ({ id, name: id.toUpperCase(), group, kind: 'roundedBox', label: id, hint: `what ${id} is for` }) as ConceptSpec

describe('factory families', () => {
  it('is every section of the catalogue except Flow and Architecture, in catalogue order (§4.18)', () => {
    expect(factoryFamilies().map((family) => family.group)).toEqual([
      'Agents',
      'Agent processes',
      'People',
      'Channels',
      'Triggers',
      'Workflows',
      'Harnesses',
      'Models',
      'Decisions',
      'Context',
      'Extensions',
      'Tools',
      'Work and code',
      'CI/CD',
      'Tests',
      'Environments',
      'Access and safety',
    ])
    expect(GENERAL_GROUPS.every((group) => (CONCEPT_GROUPS as readonly string[]).includes(group))).toBe(true)
  })

  it('holds every factory concept exactly once, in catalogue order', () => {
    const inFamilies = factoryFamilies().flatMap((family) => family.concepts.map((c) => c.id))
    const factory = CONCEPTS.filter((c) => !GENERAL_GROUPS.includes(c.group)).map((c) => c.id)
    expect(inFamilies.toSorted()).toEqual(factory.toSorted())
    for (const family of factoryFamilies()) {
      expect(family.concepts.map((c) => c.id)).toEqual(CONCEPTS.filter((c) => c.group === family.group).map((c) => c.id))
    }
  })

  it('leaves out a section that has no concepts', () => {
    const families = factoryFamilies([concept('a', 'Agents'), concept('f', 'Flow')], ['Agents', 'People', 'Flow'])
    expect(families.map((family) => family.group)).toEqual(['Agents'])
  })

  it('shows the concept last used from a family, or its first', () => {
    const [agents] = factoryFamilies()
    expect(signatureConcept(agents).id).toBe(agents.concepts[0].id)
    expect(signatureConcept(agents, agents.concepts[2].id).id).toBe(agents.concepts[2].id)
    // Something from another family, or a concept that has gone, is not this family's to show.
    expect(signatureConcept(agents, 'database').id).toBe(agents.concepts[0].id)
    expect(signatureConcept(agents, null).id).toBe(agents.concepts[0].id)
  })

  it('knows which family a concept belongs to', () => {
    expect(familyOfConcept('orchestrator')).toBe('Agents')
    expect(familyOfConcept('database')).toBeNull()
    expect(familyOfConcept('no-such-concept')).toBeNull()
    expect(familyOfConcept(null)).toBeNull()
  })

  it('names the family and says what a click does in the tooltip', () => {
    const [agents] = factoryFamilies()
    const text = familyTooltip(agents, agents.concepts[1])
    expect(text.startsWith('Agents. ')).toBe(true)
    expect(text).toContain(`Click to add ${agents.concepts[1].name}`)
    expect(text).toContain(`all ${agents.concepts.length}`)
  })

  it('lists a family in the theme of the diagram: pictures where the theme has them, basic shapes in classic', () => {
    const [agents] = factoryFamilies()
    const classic = familyEntries(agents)
    expect(classic.map((entry) => entry.id)).toEqual(agents.concepts.map((c) => c.id))
    expect(hasArtwork(classic)).toBe(false)
    expect(classic.every((entry) => entry.group === 'Agents')).toBe(true)
    const pictured = shapeThemes().find((theme) => theme.id !== 'classic')
    if (pictured) {
      const entries = familyEntries(agents, pictured.id)
      // A concept the theme has no picture for (one that is new, or a zone, which no theme draws) is its basic shape.
      for (const entry of entries) {
        const kind = agents.concepts.find((c) => c.id === entry.id)?.kind
        const hasPicture = kind !== 'zone' && packArtwork(`${pictured.id}/${entry.id}`) !== null
        expect(entry.art, entry.id).toBe(hasPicture ? `${pictured.id}/${entry.id}` : undefined)
      }
      expect(entries.some((entry) => entry.art !== undefined)).toBe(true)
    }
  })

  it('lists a pack whose shapes say other categories than its name as one section under its name, in the pack’s order: Kiro, Strands and C4 model', () => {
    for (const name of ['Kiro', 'Strands', 'C4 model']) {
      const pack = packGroups().find((one) => one.group === name)!
      const entries = familyEntries(pack)
      expect(sections(entries).map((section) => section.group), name).toEqual([name])
      expect(entries.map((entry) => entry.id), name).toEqual(pack.concepts.map((one) => one.id))
    }
    // A family of the catalogue is listed as it always was.
    for (const family of factoryFamilies()) expect(familyEntries(family), family.group).toEqual(libraryEntries(family.concepts, [family.group]))
  })
})

describe('the two families of the AI factory (the core, section 6)', () => {
  const family = (group: string) => {
    const found = factoryFamilies().find((f) => f.group === group)
    if (!found) throw new Error(`no family ${group}`)
    return found
  }
  const ids = (group: string) => family(group).concepts.map((c) => c.id)

  it('stand where the design puts them: Workflows after Triggers, Access and safety after Environments', () => {
    const order = factoryFamilies().map((f) => f.group)
    expect(order).toHaveLength(17)
    expect(order[order.indexOf('Triggers') + 1]).toBe('Workflows')
    expect(order[order.indexOf('Environments') + 1]).toBe('Access and safety')
    expect(order.at(-1)).toBe('Access and safety')
  })

  it('hold the concepts the design gives them', () => {
    expect(ids('Workflows').toSorted()).toEqual(['agent-step', 'azure-logic-apps', 'batch', 'cloudflare-workflows', 'code-step', 'durable-workflow', 'gcp-workflows', 'join', 'wait'])
    expect(ids('Access and safety').toSorted()).toEqual([
      'access-policy',
      'audit-log',
      'azure-entra-id',
      'azure-firewall',
      'azure-key-vault',
      'azure-managed-identities',
      'budget',
      'cloudflare-api-shield',
      'cloudflare-bot-management',
      'cloudflare-browser-isolation',
      'cloudflare-client-side-security',
      'cloudflare-ddos-protection',
      'cloudflare-email-security',
      'cloudflare-gateway',
      'cloudflare-network-firewall',
      'cloudflare-ssl-tls',
      'cloudflare-turnstile',
      'cloudflare-waf',
      'credential-vault',
      'egress-gateway',
      'gcp-cloud-armor',
      'gcp-cloud-kms',
      'gcp-identity-and-access-management',
      'gcp-secret-manager',
      'gcp-security-command-center',
      'identity',
      'kill-switch',
      'secret',
    ])
  })

  it('show and arm a concept of their own, and say so in the tooltip like every other family', () => {
    const workflows = family('Workflows')
    const access = family('Access and safety')
    expect(signatureConcept(workflows).id).toBe('agent-step')
    expect(signatureConcept(access).id).toBe('access-policy')
    expect(familyTooltip(workflows, signatureConcept(workflows))).toBe(
      'Workflows. Click to add Agent step. Hold, right-click or press Right for all 9',
    )
    expect(familyTooltip(access, signatureConcept(access))).toBe(
      'Access and safety. Click to add Access policy. Hold, right-click or press Right for all 28',
    )
    // What was used last from the family is what the button shows next, as everywhere on the rail.
    expect(signatureConcept(workflows, 'join').id).toBe('join')
    expect(signatureConcept(access, 'budget').id).toBe('budget')
    expect(familyOfConcept('wait')).toBe('Workflows')
    expect(familyOfConcept('kill-switch')).toBe('Access and safety')
  })

  it('lead, like every family, with a concept a theme can draw: a zone never gets a picture', () => {
    for (const f of factoryFamilies()) expect(f.concepts[0].kind, f.group).not.toBe('zone')
  })

  it('show a picture on their button in every theme, whether or not the theme has drawn the concept yet', () => {
    for (const theme of shapeThemes()) {
      for (const f of factoryFamilies()) {
        const shown = signatureConcept(f)
        const look = conceptLook(shown, theme.id)
        // Either the theme's artwork, or the concept's basic shape in its own colour: never nothing.
        if (look.art) expect(packArtwork(look.art), `${theme.id}: ${shown.id}`).toBeTruthy()
        else expect(look.kind, `${theme.id}: ${shown.id}`).toBe(shown.kind)
        expect(look.style.fill, `${theme.id}: ${shown.id}`).toMatch(/^#[0-9a-f]{6}$/i)
      }
    }
  })
})

describe('the six zones among the new concepts', () => {
  const ZONES = ['agent-runtime', 'app-container', 'durable-workflow', 'shared-filesystem', 'warm-pool', 'tenant']

  it('are zones in the catalogue', () => {
    for (const id of ZONES) expect(CONCEPTS.find((c) => c.id === id)?.kind, id).toBe('zone')
  })

  it('are offered as zones in every theme: a region stays a region whatever a theme draws', () => {
    for (const theme of shapeThemes()) {
      const entries = [
        ...factoryFamilies().flatMap((f) => familyEntries(f, theme.id)),
        // The tenant is in the Architecture vocabulary: the library offers it.
        ...familyEntries({ group: 'Architecture', concepts: CONCEPTS.filter((c) => c.group === 'Architecture') }, theme.id),
      ]
      for (const id of ZONES) {
        const entry = entries.find((e) => e.id === id)
        expect(entry?.kind, `${theme.id}: ${id}`).toBe('zone')
        expect(entry?.art, `${theme.id}: ${id}`).toBeUndefined()
      }
    }
  })

  it('belong to the families the design names, and the tenant to none of the factory families', () => {
    expect(ZONES.map((id) => familyOfConcept(id))).toEqual(['Agents', 'Channels', 'Workflows', 'Context', 'Environments', null])
  })
})

describe("how a family's flyout is laid out", () => {
  it('is a list of basic shapes in the classic theme and tiles in every theme that has pictures', () => {
    expect(familyLayout(CLASSIC_THEME)).toBe('list')
    expect(familyLayout('no-such-theme')).toBe('list')
    for (const theme of shapeThemes()) {
      if (theme.id !== CLASSIC_THEME) expect(familyLayout(theme.id), theme.id).toBe('grid')
    }
  })

  it('is the same for every family: one the theme has drawn nothing of is tiles too, each a basic shape', () => {
    // A theme with a single picture, for a concept of the Agents family.
    registerShapeTheme({ id: 'families-one-robot', name: 'One robot', description: '' }, { orchestrator: ROBOT })
    expect(familyLayout('families-one-robot')).toBe('grid')
    const undrawn = factoryFamilies().filter((f) => !hasArtwork(familyEntries(f, 'families-one-robot')))
    // Harnesses, not CI/CD: CI/CD holds AWS CodePipeline, which every theme with pictures draws with AWS's own icon.
    expect(undrawn.map((f) => f.group)).toContain('Harnesses')
    expect(undrawn.map((f) => f.group)).not.toContain('Agents')
    // The theme has drawn nothing of Workflows either, but its steps have glyphs: the pictures of the Icon tiles
    // stand in for them, so no factory part is a bare box in a theme with pictures (the specification, 7.2).
    expect(undrawn.map((f) => f.group)).not.toContain('Workflows')
    for (const f of undrawn) {
      for (const entry of familyEntries(f, 'families-one-robot')) {
        const concept = f.concepts.find((c) => c.id === entry.id)
        expect(entry.kind, entry.id).toBe(concept?.kind)
        expect(entry.fill, entry.id).toMatch(/^#[0-9a-f]{6}$/i)
      }
    }
  })

  it('follows the catalogue it is given: a theme that has drawn nothing of it is a list', () => {
    const none = [concept('a', 'Agents'), concept('b', 'Tests')]
    expect(familyLayout('families-one-robot', none)).toBe('list')
    expect(familyLayout('families-one-robot', [...none, concept('orchestrator', 'Agents')])).toBe('grid')
  })
})

describe('basic shapes', () => {
  it('holds every basic shape in rail order, then the image', () => {
    const ids = basicEntries().map((entry) => entry.id)
    expect(ids).toEqual([...BASIC_KINDS, IMAGE_ENTRY])
    // Text, note and zone stay one step away: in this flyout.
    for (const kind of ['text', 'note', 'zone', 'image']) expect(ids).toContain(kind)
    expect(basicEntries().every((entry) => entry.group === BASIC_SHAPES && entry.fill === undefined)).toBe(true)
  })

  it('is found by the words people use for a shape', () => {
    const find = (query: string) => searchLibrary(basicEntries(), query).entries.map((entry) => entry.id)
    expect(find('database')).toEqual(['cylinder'])
    expect(find('sticky')).toEqual(['note'])
    expect(find('picture')).toEqual(['image'])
    expect(find('r')[0]).toBe('roundedBox')
  })

  it('shows the shape used last, or the rounded box', () => {
    expect(signatureKind()).toBe('roundedBox')
    expect(signatureKind('zone')).toBe('zone')
    expect(signatureKind('art')).toBe('roundedBox')
    expect(signatureKind('nonsense')).toBe('roundedBox')
  })

  it('says in the tooltip what a click adds and what else is behind the button', () => {
    const text = basicTooltip('diamond')
    expect(text).toContain(`Click to add ${KINDS.diamond.name}`)
    expect(text).toContain('text, notes, zones and images')
  })
})

describe("a family's picture on its button", () => {
  it('fills the 26px box when the artwork is near square, whichever way it lies', () => {
    expect(RAIL_PICTURE).toBe(26)
    expect(railPictureSize(120, 120)).toBe(26)
    expect(railPictureSize(160, 100)).toBe(26)
    expect(railPictureSize(100, 160)).toBe(26)
    // 26 wide and exactly 16 tall already.
    expect(railPictureSize(260, 160)).toBe(26)
  })

  it('draws long, low artwork wider, until it stands 16px tall or is as wide as the button allows', () => {
    // 26 x 15 on the rail before: now 28 x 16.
    expect(railPictureSize(260, 150)).toBe(28)
    // 2:1 would be 26 x 13: at 32 it is 32 x 16.
    expect(railPictureSize(200, 100)).toBe(32)
    // 26 x 12 before: as wide as it may be, 34 x 16.
    expect(railPictureSize(260, 120)).toBe(34)
    // 26 x 9 before (a thin strip): 34 x 12.
    expect(railPictureSize(260, 90)).toBe(34)
    expect(railPictureSize(400, 40)).toBe(34)
  })

  it('lets tall, narrow artwork grow less: it must stay clear of the top and the foot of the button', () => {
    expect(railPictureSize(150, 260)).toBe(28)
    expect(railPictureSize(100, 200)).toBe(30)
    expect(railPictureSize(40, 400)).toBe(30)
  })

  it('never leaves the button, for every built-in artwork of every theme', () => {
    for (const theme of shapeThemes()) {
      for (const family of factoryFamilies()) {
        for (const entry of familyEntries(family, theme.id)) {
          if (!entry.art) continue
          const artwork = packArtwork(entry.art)
          expect(artwork, entry.art).toBeTruthy()
          if (!artwork) continue
          const size = railPictureSize(artwork.width, artwork.depth)
          expect(size, entry.art).toBeGreaterThanOrEqual(26)
          expect(size, entry.art).toBeLessThanOrEqual(artwork.width >= artwork.depth ? 34 : 30)
          // Its shorter side is at least 11px: nothing is a hairline.
          const short = (size * Math.min(artwork.width, artwork.depth)) / Math.max(artwork.width, artwork.depth)
          expect(short, entry.art).toBeGreaterThanOrEqual(11)
        }
      }
    }
  })

  it('falls back to the box for artwork without a size', () => {
    expect(railPictureSize(0, 0)).toBe(26)
    expect(railPictureSize(100, 0)).toBe(26)
  })
})

describe('the families in a short window', () => {
  it('fit when the list shows all of itself: no arrows', () => {
    expect(familiesFit({ content: 568, shown: 568, under: 0, scrolled: 0 })).toEqual({ cut: false, above: false, below: false })
    // A pixel of rounding is not an overflow.
    expect(familiesFit({ content: 568, shown: 567, under: 0, scrolled: 0 }).cut).toBe(false)
  })

  it('are cut when they do not: at the top there is more below, at the end more above, in between both', () => {
    expect(familiesFit({ content: 568, shown: 344, under: 0, scrolled: 0 })).toEqual({ cut: true, above: false, below: true })
    expect(familiesFit({ content: 568, shown: 318, under: 26, scrolled: 100 })).toEqual({ cut: true, above: true, below: true })
    expect(familiesFit({ content: 568, shown: 318, under: 26, scrolled: 250 })).toEqual({ cut: true, above: true, below: false })
  })

  it('lose the arrows when the list would fit without their strip (the strip is not its own reason)', () => {
    // The window grew: with the strip gone the 568px of buttons fit the 570px there is.
    expect(familiesFit({ content: 568, shown: 544, under: 26, scrolled: 0 })).toEqual({ cut: false, above: false, below: false })
    // Two pixels short of fitting: the strip stays, and stays once it has taken its room.
    expect(familiesFit({ content: 568, shown: 566, under: 0, scrolled: 0 }).cut).toBe(true)
    expect(familiesFit({ content: 568, shown: 540, under: 26, scrolled: 0 })).toEqual({ cut: true, above: false, below: true })
  })

  it('scroll by whole rows, most of what shows, keeping a button in view', () => {
    // 318px shows eight rows of 38 and a bit: seven rows.
    expect(pageStep(318, 38)).toBe(266)
    expect(pageStep(198, 38)).toBe(152)
    // Never less than one row, however little shows.
    expect(pageStep(50, 38)).toBe(38)
    expect(pageStep(76, 38)).toBe(38)
    // Without a row to measure (one button), what shows.
    expect(pageStep(120, 0)).toBe(120)
  })
})
