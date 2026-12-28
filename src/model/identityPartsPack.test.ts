import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { applyOps } from '../api/ops'
import { parseArtwork } from '../art/parse'
import { packArtwork, shapeThemes } from '../art/registry'
import signs from '../art/signs.json'
import { fallbackTile } from '../art/tile'
import { wearsPictureOf } from '../art/wears'
import { readCopiedShape } from '../packs/copied'
import { copiedShapeId } from '../packs/id'
import type { ShapeLists } from '../packs/shape'
import { shippedPacks } from '../packs/shipped'
import { cameAfterEveryPack, ofAPackAfter } from '../testing/cameAfterAPack'
import { cloudMakers } from './cloudMakers'
import { conceptById, conceptLook, CONCEPTS, createDocument, createNode, KINDS, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { resolveNodeFactory } from './factory'
import { parseDocument, serializeDocument } from './validate'

/**
 * The four shapes of the pack "Identity parts" (builtin/identity-parts): the parts of who may do what, for a drawing
 * that stands on no cloud of one maker. A Role is what a person or a program takes on for a while, a Token is a pass
 * that holds for a short time, a Permission is one thing that may be done and a Group is people or programs that share
 * what they may do. The four have one colour and are told apart by outline and sign. Icon tiles draws each with a tile
 * of its own, and the other sets show the picture of the built-in shape it is most like. None takes part when a
 * diagram runs. A policy gets no shape here: the word finds the shape Access policy, and "user" the shape User.
 */
const FILL = '#8fd9c4'
const shape = (part: string, name: string, kind: string, width: number, wears: string) => ({ id: `identity-parts-${part}`, name, kind, width, sign: `custom:${part}`, wears })
const SHAPES = [
  shape('role', 'Role', 'roundedBox', 120, 'identity'),
  shape('token', 'Token', 'parallelogram', 130, 'secret'),
  shape('permission', 'Permission', 'hexagon', 130, 'access-policy'),
  shape('group', 'Group', 'ellipse', 130, 'person'),
]
const IDS: readonly string[] = SHAPES.map((one) => one.id)
const concept = (id: string): ConceptSpec => conceptById(id)!
const pack = () => SHIPPED_PACKS.find((taken) => taken.id === 'identity-parts')
const files = () => shippedPacks().find((taken) => taken.id === 'identity-parts')?.shapes ?? []
const SIGNS = signs as Record<string, { glyph: string }>
/** The words that people type for each of the four, beside its name. */
const FOUND_BY: Readonly<Record<string, readonly string[]>> = {
  'identity-parts-role': ['assume'],
  'identity-parts-token': ['pass', 'temporary credentials', 'session'],
  'identity-parts-permission': ['grant', 'allowed'],
  'identity-parts-group': ['members'],
}
const first = (typed: string): string | undefined => findConcepts(typed)[0]?.id
/** The ids that a refusal of a shape asked for by name offers, in its order. */
const offered = (written: string): string[] => {
  try {
    applyOps(createDocument('Asked by name'), [{ op: 'addShape', concept: written }])
    return []
  } catch (error) {
    return [...((error as Error).message.match(/Did you mean ([^?]*)\?/)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((hit) => hit[1])
  }
}

describe('the shapes of the pack "Identity parts"', () => {
  it('are the four files of the pack, in its order: Role, Token, Permission, Group, each id beginning with the folder’s name', () => {
    expect(pack()?.name).toBe('Identity parts')
    expect(files().map((file) => file.id).sort()).toEqual([...IDS].sort())
    expect(CONCEPTS.filter((spec) => spec.id.startsWith('identity-parts-')).map((spec) => spec.id)).toEqual(IDS)
  })

  it('come with a pack whose small file says its three sentences to the letter, each inside its room', () => {
    expect(pack()?.about).toBe('The parts of who may do what as shapes: a role, a token, a permission and a group.')
    expect(pack()?.use).toBe('When a drawing shows who may do what: who takes on a role, what a token allows and who is in a group. For the rules as a whole, see Access policy.')
    expect(pack()?.together).toBe('A person or a program takes on a Role for a while and gets a Token that holds for a short time. A Group shares what its members may do. An Access policy says which Permissions a Role or a Group has.')
    expect([pack()!.about.length <= 120, (pack()!.use ?? '').length <= 160, (pack()!.together ?? '').length <= 240]).toEqual([true, true, true])
  })

  it('come in a pack that stays off the left bar and is no cloud maker’s: it says no notice', () => {
    expect([pack()?.bar, pack()?.notice]).toEqual([false, undefined])
    expect(cloudMakers().map((maker) => maker.id)).not.toContain('identity-parts')
  })

  it('stand last in Architecture but for the packs that came later, the services of a cloud maker left out, each under its name, which is its label, with its outline and the colour of the pack, 60 deep', () => {
    for (const { id, name, kind, width } of SHAPES) expect(concept(id), id).toMatchObject({ name, label: name, group: 'Architecture', kind, style: { fill: FILL }, size: { width, depth: 60 } })
    const cameLater = ofAPackAfter('identity-parts')
    expect(CONCEPTS.filter((spec) => spec.group === 'Architecture' && !cameLater(spec.id) && !cameAfterEveryPack(spec.id) && !cloudMakers().some((maker) => maker.shapes.some((one) => one.id === spec.id))).map((spec) => spec.id).slice(-IDS.length)).toEqual(IDS)
    expect(new Set(SHAPES.map((one) => one.kind)).size).toBe(SHAPES.length)
  })

  it('say in their files a run of the role none; none says a sign, a likeness, a plain outline or a label', () => {
    for (const file of files()) {
      const said = JSON.parse(file.text) as Record<string, unknown>
      expect(said.run, file.id).toEqual({ role: 'none' })
      expect(Object.keys(said).filter((key) => ['like', 'glyph', 'plain', 'label', 'sim', 'aws'].includes(key)), file.id).toEqual([])
    }
  })

  it('are given no work by a run, as a Boundary is given none', () => {
    const drawing = createDocument()
    const runOf = (id: string) => resolveNodeFactory(drawing, createNode({ concept: id, layerId: drawing.layers[0].id }))
    for (const id of IDS) expect(runOf(id), id).toEqual(runOf('boundary'))
  })

  it('say each everyday word in the hint or in the words of the file, and no word of the hint a second time in the words', () => {
    for (const id of IDS) {
      const hint = concept(id).hint.toLowerCase().split(/[^a-z0-9]+/)
      const words = (concept(id).words ?? '').split(' ').filter((word) => word !== '')
      const said = [...concept(id).name.toLowerCase().split(' '), ...hint, ...words]
      expect(FOUND_BY[id].flatMap((typed) => typed.split(' ')).filter((word) => !said.includes(word)), id).toEqual([])
      expect(words.filter((word) => hint.includes(word)), id).toEqual([])
    }
  })

  it('say the word of no cloud maker in a name, a hint or an everyday word: the words that name a part of AWS find the icon that AWS drew', () => {
    for (const id of IDS) {
      const said = `${concept(id).name} ${concept(id).hint} ${concept(id).words ?? ''}`.toLowerCase().split(/[^a-z0-9]+/)
      expect(said.filter((word) => ['iam', 'sts', 'aws', 'amazon'].includes(word)), id).toEqual([])
    }
  })

  it('are found by an agent that asks the catalogue for a whole name: a Role, a Token and a Permission first, a Group right behind a Security group, which was there before it', () => {
    expect(['role', 'token', 'permission'].map(first)).toEqual(['identity-parts-role', 'identity-parts-token', 'identity-parts-permission'])
    expect(findConcepts('group').slice(0, 2).map((one) => one.id)).toEqual(['cloud-security-group', 'identity-parts-group'])
  })

  it('are listed for an agent that asks the catalogue for an everyday word of theirs', () => {
    for (const id of IDS) for (const typed of FOUND_BY[id]) expect(findConcepts(typed).map((one) => one.id), typed).toContain(id)
  })

  it('answer an agent first for these words of their names, hints and everyday words and for no other', () => {
    const said = new Set(IDS.flatMap((id) => `${concept(id).name} ${concept(id).hint} ${concept(id).words ?? ''}`.toLowerCase().split(/[^a-z0-9]+/)).filter((word) => word !== ''))
    expect([...said].filter((word) => IDS.includes(first(word) ?? '')).sort()).toEqual(['assume', 'grant', 'holder', 'permission', 'role', 'token'])
  })

  it('leave an Access policy the first answer for “policy” and a User for “user”: neither word gets a new shape', () => {
    expect(['policy', 'polic', 'access policy', 'user'].map(first)).toEqual(['access-policy', 'access-policy', 'access-policy', 'user'])
    expect(offered('policy')).toEqual(['access-policy'])
    const named = CONCEPTS.filter((spec) => /\bpolicy\b/i.test(spec.name) && !spec.id.startsWith('aws-')).map((spec) => spec.id)
    expect(named.filter((id) => !cameAfterEveryPack(id))).toEqual(['access-policy'])
    // Two shapes past the first set of their pack hold the word in their names, and stand behind the Access policy.
    expect(named.filter(cameAfterEveryPack)).toEqual(['abstract-platform-policy-governance', 'abstract-policy-as-code'])
  })

  it('leave the first answer of the catalogue as it was for the words that an agent or a script asked before they came', () => {
    expect(['identity', 'access', 'permissions', 'iam', 'secret', 'user', 'boundary', 'parts', 'session', 'credentials', 'temporary', 'allowed', 'members'].map(first)).toEqual([
      'identity', 'access-policy', 'aws-verified-permissions', 'aws-identity-and-access-management', 'secret', 'user', 'boundary', 'data-parts-record', 'agent-session', 'strands-box', 'ephemeral-agent', 'egress-gateway', 'long-term-memory',
    ])
  })

  it('are put on a drawing by an agent that names one: by its id, and by its name in any capitals', () => {
    for (const { id, name } of SHAPES) {
      for (const written of [id, name, name.toLowerCase(), name.toUpperCase()]) {
        const drawn = applyOps(createDocument('Named'), [{ op: 'addShape', concept: written }])
        expect(Object.values(drawn.doc.nodes).map((node) => node.concept), written).toEqual([id])
      }
    }
  })

  it('stand behind the icon that AWS drew where a part of AWS is asked for by name: that icon is the first id that is offered', () => {
    const ROLE = 'aws-res-identity-access-management-role'
    const CREDENTIAL = 'aws-res-identity-access-management-temporary-security-credential'
    expect(Object.fromEntries(['IAM Role', 'aws_iam_role', 'an iam role', 'AWS role', 'IAM token', 'IAM STS token', 'AWS STS token', 'AWS token', 'IAM MFA token'].map((written) => [written, offered(written)[0]]))).toEqual({
      'IAM Role': ROLE,
      aws_iam_role: ROLE,
      'an iam role': ROLE,
      'AWS role': ROLE,
      'IAM token': CREDENTIAL,
      'IAM STS token': CREDENTIAL,
      'AWS STS token': CREDENTIAL,
      'AWS token': CREDENTIAL,
      'IAM MFA token': 'aws-res-identity-access-management-mfa-token',
    })
  })

  it('are saved in a drawing and opened again as the same drawing, with nothing mended', () => {
    const drawn = applyOps(createDocument('Who may open the shed of a made-up rowing club'), IDS.map((id) => ({ op: 'addShape', concept: id })))
    expect(drawn.results).toHaveLength(IDS.length)
    const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc)))
    expect(opened.repairs).toBe(0)
    const shapes = (doc: typeof drawn.doc) => Object.values(doc.nodes).map((node) => ({ concept: node.concept, label: node.label, kind: node.kind, fill: node.style.fill }))
    expect(shapes(opened.doc)).toEqual(shapes(drawn.doc))
    expect(shapes(opened.doc).map((one) => one.label)).toEqual(SHAPES.map((one) => one.name))
  })
})

describe('what was there before the pack "Identity parts"', () => {
  /** The lists that a pack of a person is read with here: the outlines and the families of the app. */
  const LISTS: ShapeLists<string, string> = {
    kinds: Object.keys(KINDS),
    groups: ['Architecture'],
    hasGlyph: () => false,
    shipped: () => undefined,
  }

  it('reads a shape of a pack of a person that bears the name of one of the four as before, and keeps it under the id of its own pack, a folder named identity-parts too', () => {
    for (const [file, name] of SHAPES.map((one) => [one.id.replace('identity-parts-', ''), one.name])) {
      const read = readCopiedShape(file, JSON.stringify({ name, hint: 'A part of a made-up rowing club', group: 'Architecture', kind: 'box' }), LISTS)
      expect(read, name).toMatchObject({ ok: true, shape: { id: file, name } })
      for (const folder of ['rowing-club', 'identity-parts']) {
        const id = copiedShapeId(folder, file)
        expect(id, `${folder} ${file}`).toBe(`x-${folder}.${file}`)
        expect(conceptById(id!), id!).toBeUndefined()
      }
    }
  })

  it('opens a drawing that holds the older shapes of identity and the parts that AWS drew for a role, permissions, a credential and a token with the same shapes, and nothing mended', () => {
    const older = ['identity', 'access-policy', 'secret', 'credential-vault', 'user', 'cloud-security-group', 'boundary', 'aws-res-identity-access-management-role', 'aws-res-identity-access-management-permissions', 'aws-res-identity-access-management-temporary-security-credential', 'aws-res-identity-access-management-mfa-token']
    const drawn = applyOps(createDocument('The till of a made-up bakery'), older.map((id) => ({ op: 'addShape', concept: id })))
    const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc)))
    expect(opened.repairs).toBe(0)
    expect(Object.values(opened.doc.nodes).map((node) => node.concept)).toEqual(older)
  })

  it('puts on a drawing the shape that a name or a word of the four put there before', () => {
    const put = (written: string) => Object.values(applyOps(createDocument('Named before'), [{ op: 'addShape', concept: written }]).doc.nodes).map((node) => node.concept)
    expect(['session', 'user', 'identity', 'access policy', 'security group', 'secret'].flatMap(put)).toEqual(['agent-session', 'user', 'identity', 'access-policy', 'cloud-security-group', 'secret'])
  })
})

describe('how a shape of the pack "Identity parts" is drawn', () => {
  const others = shapeThemes().map((set) => set.id).filter((set) => set !== 'classic' && set !== 'tiles')

  it('is a tile of its own in Icon tiles, in the colour of the pack, and no two of the four are alike', () => {
    for (const { id } of SHAPES) {
      expect(conceptLook(concept(id), 'tiles'), id).toMatchObject({ kind: 'art', art: `tiles/${id}` })
      expect(packArtwork(`tiles/${id}`)?.bodyFill, id).toBe(FILL)
    }
    expect(new Set(SHAPES.map(({ id }) => JSON.stringify(packArtwork(`tiles/${id}`)))).size).toBe(SHAPES.length)
  })

  it('is no tile of an Identity, an Access policy, Secrets, a Credential vault, a User, a Person or a Key', () => {
    const theirs = ['identity', 'access-policy', 'secret', 'credential-vault', 'user', 'person', 'data-parts-key'].map((id) => JSON.stringify(packArtwork(`tiles/${id}`)))
    for (const { id } of SHAPES) expect(theirs, id).not.toContain(JSON.stringify(packArtwork(`tiles/${id}`)))
  })

  it('is the tile that the app’s own tile maker draws with the sign of its row in the table of signs, and the tile shows that sign', () => {
    for (const { id, sign } of SHAPES) {
      expect(SIGNS[id]?.glyph, id).toBe(sign)
      const made = fallbackTile({ ...concept(id), glyph: sign })
      expect(made, id).toContain('data-role="mark"')
      expect(packArtwork(`tiles/${id}`), id).toEqual(parseArtwork(made as string).artwork)
    }
  })

  it('wears, in each of the other sets, that set’s picture of the built-in shape it is most like', () => {
    expect(others).toHaveLength(7)
    for (const { id, wears } of SHAPES) {
      expect(wearsPictureOf(id), id).toBe(wears)
      for (const set of others) {
        expect(conceptLook(concept(id), set).art, `${id} in ${set}`).toBe(`${set}/${id}`)
        expect(packArtwork(`${set}/${id}`), `${id} in ${set}`).toEqual(packArtwork(`${set}/${wears}`))
      }
    }
  })

  it('is its outline in its colour in Classic shapes', () => {
    for (const { id, kind } of SHAPES) {
      const look = conceptLook(concept(id), 'classic')
      expect({ kind: look.kind, art: look.art, fill: look.style.fill }, id).toEqual({ kind, art: undefined, fill: FILL })
    }
  })

  it('has a sign that no other of the four has, and no other shape of Architecture, a cloud maker’s service that stands there counted', () => {
    const mine = SHAPES.map((one) => one.sign)
    expect(new Set(mine).size).toBe(SHAPES.length)
    const neighbours = CONCEPTS.filter((spec) => spec.group === 'Architecture' && !IDS.includes(spec.id))
    expect(neighbours.filter((spec) => mine.includes(SIGNS[spec.id]?.glyph) || (spec.glyph !== undefined && mine.includes(spec.glyph))).map((spec) => spec.id)).toEqual([])
  })
})
