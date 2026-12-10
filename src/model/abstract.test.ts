import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { packArtwork, shapeThemes } from '../art/registry'
import signs from '../art/signs.json'
import { wearsPictureOf } from '../art/wears'
import { shippedPacks } from '../packs/shipped'
import { libraryEntries, searchLibrary } from '../ui/rail/library'
import { conceptById, conceptLook, CONCEPTS, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'

/**
 * The first shapes of the pack "Abstract bindings" (builtin/abstract): the parts of a software factory with no
 * product named. A card "Definition", a plain "Slot", seven stations and five gates. Orange is the line, where
 * work moves: a rounded square is a station, a diamond a gate. Icon tiles draws each with a tile of its own;
 * the six other sets show the picture of the built-in shape it is most like.
 */
const YELLOW = '#ffd23f'
const SMOKE = '#dfe5ee'
const ORANGE = '#ff9a3d'
const station = (part: string, wears: string) => ({ id: `abstract-station-${part}`, name: `${part[0].toUpperCase()}${part.slice(1)} station`, label: `${part[0].toUpperCase()}${part.slice(1)}`, kind: 'roundedBox', fill: ORANGE, wears })
const gate = (part: string, name: string, label: string) => ({ id: `abstract-gate-${part}`, name, label, kind: 'diamond', fill: ORANGE, wears: 'approval-gate' })
const SHAPES = [
  { id: 'abstract-definition', name: 'Factory definition', label: 'Definition', kind: 'note', fill: YELLOW, wears: 'spec' },
  { id: 'abstract-slot', name: 'Slot', label: 'Slot', kind: 'hexagon', fill: SMOKE, wears: 'external' },
  station('intake', 'trigger'),
  station('specify', 'agent-step'),
  station('build', 'agent-step'),
  station('verify', 'evaluator'),
  station('accept', 'approval-gate'),
  station('release', 'cd-pipeline'),
  station('learn', 'self-learning-loop'),
  gate('spec', 'Spec gate', 'Spec gate'),
  gate('merge', 'Merge gate', 'Merge gate'),
  gate('deploy', 'Deploy gate', 'Deploy gate'),
  gate('binding-change', 'Binding-change gate', 'Binding change'),
  gate('production-action', 'Production action gate', 'Action gate'),
]
const IDS: readonly string[] = SHAPES.map((shape) => shape.id)
const concept = (id: string): ConceptSpec => conceptById(id)!
/** Twenty makers and products that a factory is often built with: the pack names none of them. */
const VENDORS = ['github', 'gitlab', 'bitbucket', 'jira', 'trello', 'zendesk', 'jenkins', 'circleci', 'vercel', 'netlify', 'cloudflare', 'aws', 'azure', 'google', 'kubernetes', 'docker', 'datadog', 'sentry', 'pagerduty', 'terraform']
const SIGNS = signs as Record<string, { glyph: string }>

describe('the shapes of the pack "Abstract bindings"', () => {
  it('are the files of the pack, in the order of a factory\'s line: the card and the slot, the stations from intake to learn, then the gates', () => {
    const pack = SHIPPED_PACKS.find((taken) => taken.id === 'abstract')
    expect(pack?.name).toBe('Abstract bindings')
    expect(pack?.about).toBe('The parts of a software factory with no product named: stations, gates and slots to bind to products later.')
    expect(pack?.shapes.map((shape) => shape.id).sort()).toEqual([...IDS].sort())
    expect(CONCEPTS.filter((spec) => spec.id.startsWith('abstract-')).map((spec) => spec.id)).toEqual(IDS)
  })

  it('stand at the end of Architecture, each under its name and its label, with the outline and the colour of its kind', () => {
    for (const { id, name, label, kind, fill } of SHAPES) {
      expect(concept(id), id).toMatchObject({ name, label, group: 'Architecture', kind, style: { fill } })
    }
    expect(CONCEPTS.filter((spec) => spec.group === 'Architecture').map((spec) => spec.id).slice(-IDS.length)).toEqual(IDS)
  })

  it('name none of twenty makers and products in a name, a label, a hint or the words they are found by', () => {
    expect(new Set(VENDORS).size).toBe(20)
    for (const id of IDS) {
      const { name, label, hint, words } = concept(id)
      const said = [name, label, hint, words ?? ''].join(' ').toLowerCase().split(/[^a-z0-9]+/)
      expect(VENDORS.filter((vendor) => said.includes(vendor)), id).toEqual([])
    }
  })

  it('say in their files neither how they run nor what they are like, and name no sign and no plain outline', () => {
    const files = shippedPacks().find((pack) => pack.id === 'abstract')?.shapes ?? []
    expect(files.map((file) => file.id).sort()).toEqual([...IDS].sort())
    for (const file of files) {
      const said = Object.keys(JSON.parse(file.text) as Record<string, unknown>)
      expect(said.filter((key) => ['like', 'run', 'glyph', 'plain'].includes(key)), file.id).toEqual([])
    }
  })
})

describe('how an abstract binding is drawn', () => {
  const others = shapeThemes().map((set) => set.id).filter((set) => set !== 'classic' && set !== 'tiles')

  it('is a tile of its own in Icon tiles, in its own colour, and no two of the fourteen are alike', () => {
    for (const { id, fill } of SHAPES) {
      expect(conceptLook(concept(id), 'tiles'), id).toMatchObject({ kind: 'art', art: `tiles/${id}` })
      expect(packArtwork(`tiles/${id}`)?.bodyFill, id).toBe(fill)
    }
    expect(new Set(IDS.map((id) => JSON.stringify(packArtwork(`tiles/${id}`)))).size).toBe(IDS.length)
  })

  it('wears, in each of the six other sets, that set\'s picture of the built-in shape it is most like', () => {
    expect(others).toHaveLength(6)
    for (const { id, wears } of SHAPES) {
      expect(wearsPictureOf(id), id).toBe(wears)
      for (const set of others) {
        expect(conceptLook(concept(id), set).art, `${id} in ${set}`).toBe(`${set}/${id}`)
        expect(packArtwork(`${set}/${id}`), `${id} in ${set}`).toEqual(packArtwork(`${set}/${wears}`))
      }
    }
  })

  it('is its outline in its colour in Classic shapes', () => {
    for (const { id, kind, fill } of SHAPES) {
      const look = conceptLook(concept(id), 'classic')
      expect({ kind: look.kind, art: look.art, fill: look.style.fill }, id).toEqual({ kind, art: undefined, fill })
    }
  })

  it('has a sign that no other of the fourteen has, and no other shape of Architecture or of Flow', () => {
    const mine = IDS.map((id) => SIGNS[id]?.glyph)
    expect(mine.filter((sign) => typeof sign !== 'string')).toEqual([])
    expect(new Set(mine).size).toBe(IDS.length)
    const neighbours = CONCEPTS.filter((spec) => (spec.group === 'Architecture' || spec.group === 'Flow') && !IDS.includes(spec.id))
    expect(neighbours.filter((spec) => mine.includes(SIGNS[spec.id]?.glyph)).map((spec) => spec.id)).toEqual([])
  })
})

describe('finding the abstract bindings', () => {
  const entries = libraryEntries()
  const leads = (typed: string): string | undefined => {
    const found = searchLibrary(entries, typed)
    return found.entries[found.best]?.id
  }

  it.each(['abstract', 'abstract bindings'])('"%s" lists the fourteen in the Library, the card first', (typed) => {
    expect(searchLibrary(entries, typed).entries.map((entry) => entry.id)).toEqual(IDS)
    expect(leads(typed)).toBe('abstract-definition')
  })

  it('"abstract" lists the fourteen to an agent that asks the catalogue', () => {
    expect(findConcepts('abstract').map((found) => found.id)).toEqual(IDS)
  })

  it.each([
    ['intake', 'abstract-station-intake'],
    ['specify', 'abstract-station-specify'],
    ['verify', 'abstract-station-verify'],
    ['learn', 'abstract-station-learn'],
    ['definition', 'abstract-definition'],
    ['slot', 'abstract-slot'],
    ['binding change', 'abstract-gate-binding-change'],
    ['action gate', 'abstract-gate-production-action'],
  ])('"%s", the whole name or the whole label of a shape of the pack, leads to it in the Library', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })

  it.each([
    ['build', 'build'],
    ['release', 'release'],
    ['accept', 'acceptance-tests'],
    ['spec', 'spec'],
    ['merge', 'merge-queue'],
    ['deploy', 'deploy'],
    ['gate', 'llm-gateway'],
    ['approval', 'approval-gate'],
    ['queue', 'queue'],
    ['workspace', 'sandbox'],
    ['triage', 'triage-agent'],
    ['review', 'reviewer-agent'],
    ['plan', 'planning'],
    ['rollback', 'rollback'],
  ])('"%s" still leads to the shape it led to before the pack came', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })
})
