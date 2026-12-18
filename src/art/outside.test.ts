import { describe, expect, it } from 'vitest'
import { describeChanges } from '../api/diff'
import { applyOps } from '../api/ops'
import { describeDocument } from '../api/outline'
import { CONCEPTS, conceptById, conceptLook, createNode } from '../model/defaults'
import { applyShapeTheme, shapeThemeOf } from '../model/themes'
import type { ArchDocument, NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { loadSample } from '../samples'
import { useDoc } from '../store/docStore'
import {
  isFormerFill,
  isOfficialArt,
  isOutsideSet,
  isShapeTheme,
  isUnknownSet,
  lookArtwork,
  packArtIds,
  packArtwork,
  registerShapeTheme,
  setFormerFills,
  shapeThemes,
  shapeThemesVersion,
  subscribeShapeThemes,
  packPictureId,
  themeArtId,
} from './registry'
import { picturesShownBy, picturesShownByAll } from './testing/setSizes'

/**
 * A set from outside the build (an extension's: its id begins "x-") comes and goes while the app runs, and no
 * drawing loses its look for it.
 *
 * The measured loss this file holds cured: "Agent platform 2027", 51
 * shapes of which 43 are pictures, was put in a set that came late; read again without the set, all 43 came
 * back as basic shapes of another size and the kept copy was written without one name of the set.
 */

/** A picture of the set's own, in a box no built-in set draws a concept in (so a size says whose picture it is). */
const own = (fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 70" data-height="30"><rect x="5" y="5" width="140" height="60" fill="${fill}" data-role="body"/></svg>`

const LOOK = { id: 'x-look', name: 'Look', description: 'For tests: a set from outside that drew two concepts.' }
/** Two concepts the reference uses: the set drew these and nothing else. */
const DRAWN = { 'always-on-agent': own('#0b3d91'), 'task-board': own('#0b3d92') }

/** The first-run example, as the app opens it (in Icon tiles). */
function reference(): ArchDocument {
  const doc = loadSample('agent-platform-2027')
  if (!doc) throw new Error('the reference is not among the samples')
  return doc
}

/** Every shape of the document's open diagram that is a picture. */
const pictures = (doc: ArchDocument): NodeItem[] => Object.values(doc.nodes).filter((node) => node.kind === 'art')
const inSet = (doc: ArchDocument, set: string): NodeItem[] => Object.values(doc.nodes).filter((node) => node.art?.startsWith(`${set}/`))
const looks = (doc: ArchDocument) => Object.fromEntries(Object.values(doc.nodes).map((node) => [node.id, { kind: node.kind, art: node.art, size: node.size }]))

describe('the id of a set from outside', () => {
  it('begins "x-" and is an extension\'s id; no built-in set and no test\'s own has one', () => {
    for (const id of ['x-look', 'x-blueprint', 'x-9', 'x-a-b-c', `x-${'a'.repeat(30)}`]) expect(isOutsideSet(id), id).toBe(true)
    for (const id of ['x-', 'x', 'X-look', 'x-Look', 'x--look', 'x-look/inbox', 'x-lo ok', `x-${'a'.repeat(31)}`, 'look-x-', 'tiles', 'classic', 'next', '', null, undefined, 7]) {
      expect(isOutsideSet(id), String(id)).toBe(false)
    }
    for (const theme of shapeThemes()) expect(isOutsideSet(theme.id), theme.id).toBe(false)
  })
})

describe('a drawing in a set from outside that is not there when it is read', () => {
  it('keeps every picture, every name of the set and every size: 43 of 43 (the measured loss, cured)', () => {
    const giveBack = registerShapeTheme(LOOK, DRAWN)
    const drawn = applyShapeTheme(reference(), LOOK.id)
    expect(Object.keys(drawn.nodes)).toHaveLength(51)
    expect(pictures(drawn)).toHaveLength(43)
    // Every picture names the set: the two it drew, and the 41 that stand in (9 of them concepts with no glyph,
    // which a set that is not from outside leaves as basic shapes).
    expect(inSet(drawn, LOOK.id)).toHaveLength(43)
    expect(drawn.settings.shapeTheme).toBe(LOOK.id)
    const text = serializeDocument(drawn)
    expect(text.split(`"${LOOK.id}/`).length - 1).toBe(43)

    giveBack()
    expect(isShapeTheme(LOOK.id)).toBe(false)
    const away = parseDocument(text)
    expect(away.warnings.filter((warning) => warning.includes(LOOK.id))).toEqual([])
    expect(away.warnings.filter((warning) => warning.includes('basic shape') || warning.includes('rounded box'))).toEqual([])
    expect(pictures(away.doc)).toHaveLength(43)
    expect(inSet(away.doc, LOOK.id)).toHaveLength(43)
    expect(looks(away.doc)).toEqual(looks(drawn))
    expect(away.doc.settings.shapeTheme).toBe(LOOK.id)
    // What is written again (the kept copy, a save) names the set as often as before.
    expect(serializeDocument(away.doc).split(`"${LOOK.id}/`).length - 1).toBe(43)
    expect(serializeDocument(away.doc)).toBe(text)

    // Each is drawn: with Icon tiles' picture of its concept, the very object, and nothing is remembered of the id.
    for (const node of pictures(away.doc)) {
      const concept = node.concept as string
      expect(packArtwork(node.art), node.art).not.toBeNull()
      expect(packArtwork(node.art), node.art).toBe(packArtwork(`tiles/${concept}`))
    }
    expect(packArtIds().filter((id) => id.startsWith(`${LOOK.id}/`))).toEqual([])
  })

  it('shows the set\'s own pictures again the moment the set is back, with nothing of the document changed', () => {
    const first = registerShapeTheme(LOOK, DRAWN)
    const text = serializeDocument(applyShapeTheme(reference(), LOOK.id))
    first()
    const away = parseDocument(text).doc
    const agent = Object.values(away.nodes).find((node) => node.concept === 'always-on-agent') as NodeItem
    expect(packArtwork(agent.art)).toBe(packArtwork('tiles/always-on-agent'))

    const giveBack = registerShapeTheme(LOOK, DRAWN)
    expect(packArtwork(agent.art)?.bodyFill).toBe('#0b3d91')
    expect(packArtwork(agent.art)?.width).toBe(150)
    // The shape kept the size it was written with, which was the set's own picture's.
    expect(agent.size).toMatchObject({ width: 150, depth: 70, height: 30 })
    expect(serializeDocument(parseDocument(text).doc)).toBe(text)
    giveBack()
  })

  it('is drawn with its maker\'s own picture where the concept has one, there or not, and that is not repainted', () => {
    for (const concept of ['bedrock', 'aws-lambda', 'codepipeline']) {
      const id = `x-nowhere/${concept}`
      expect(themeArtId('x-nowhere', concept), concept).toBe(id)
      expect(isOfficialArt(id), concept).toBe(true)
      expect(packArtwork(id), concept).toBe(packArtwork(`tiles/${concept}`))
    }
    // A picture the set brings for such a concept is never shown (the check at the door refuses it).
    const giveBack = registerShapeTheme({ id: 'x-marks', name: 'Marks', description: '' }, { bedrock: own('#123456') })
    expect(packArtwork('x-marks/bedrock')).toBe(packArtwork('tiles/bedrock'))
    expect(packArtwork('x-marks/bedrock')?.bodyFill).not.toBe('#123456')
    giveBack()
  })

  it('stands in for every concept of the catalogue that is not a zone, does not stay plain and is not drawn by its pack, and for nothing that is no concept', () => {
    for (const concept of CONCEPTS) {
      const id = themeArtId('x-nowhere', concept.id)
      const ofItsPack = packPictureId(concept.id)
      if (concept.kind !== 'zone' && ofItsPack !== null) {
        // A shape that its pack draws is that picture in every set, whether or not its file says plain: no set stands in for it.
        expect([id, conceptLook(concept, 'x-nowhere').art], concept.id).toEqual([null, ofItsPack])
        continue
      }
      if (concept.kind === 'zone' || concept.plain) {
        // A zone stays a region in every set, and a shape that stays plain its outline: no set draws one.
        expect(conceptLook(concept, 'x-nowhere').kind, concept.id).toBe(concept.kind)
        continue
      }
      expect(id, concept.id).toBe(`x-nowhere/${concept.id}`)
      expect(conceptLook(concept, 'x-nowhere'), concept.id).toMatchObject({ kind: 'art', art: id })
      expect(conceptLook(concept, 'x-nowhere').size, concept.id).toEqual(conceptLook(concept, 'tiles').size)
    }
    for (const no of ['no-such-concept', 'constructor', '', '../inbox']) {
      expect(themeArtId('x-nowhere', no), no).toBeNull()
      expect(packArtwork(`x-nowhere/${no}`), no).toBeNull()
    }
    expect(packArtwork('x-nowhere')).toBeNull()
  })

  it('is not offered: the list of sets and "is this a shape theme" know only what is registered', () => {
    expect(isShapeTheme('x-nowhere')).toBe(false)
    expect(shapeThemes().map((theme) => theme.id)).not.toContain('x-nowhere')
    // No person and no script can ask for it: it has no row and no command, and a script's setting is refused.
    expect(() => applyOps(reference(), [{ op: 'setSettings', shapeTheme: 'x-nowhere' }])).toThrow()
    // The model's own step reads a set from outside as `shapeThemeOf` does, there or not (what an undo into a
    // set that is away is compared with); any other id that is no set gives Classic, as before.
    expect(applyShapeTheme(reference(), 'x-nowhere').settings.shapeTheme).toBe('x-nowhere')
    expect(applyShapeTheme(reference(), 'nowhere').settings.shapeTheme).toBe('classic')
  })
})

describe('a set whose id does not begin "x-"', () => {
  it('is answered exactly as before: not there, its pictures are no pictures and the reader repairs the shapes', () => {
    const giveBack = registerShapeTheme({ id: 'late-look', name: 'Late', description: '' }, DRAWN)
    const drawn = applyShapeTheme(reference(), 'late-look')
    // Of the 43, those whose concept the set drew, that have a glyph or that have their maker's own picture
    // name the set; a concept with no glyph that the set did not draw is a basic shape, as ever.
    const named = Object.values(reference().nodes).filter(
      (node) =>
        node.kind === 'art' &&
        node.concept !== undefined &&
        (node.concept in DRAWN || conceptById(node.concept)?.glyph !== undefined || isOfficialArt(`tiles/${node.concept}`)),
    ).length
    expect(named).toBeGreaterThan(0)
    expect(named).toBeLessThan(43)
    expect(inSet(drawn, 'late-look')).toHaveLength(named)
    const text = serializeDocument(drawn)
    giveBack()
    expect(themeArtId('late-look', 'always-on-agent')).toBeNull()
    expect(themeArtId('late-look', 'inbox')).toBeNull()
    expect(packArtwork('late-look/always-on-agent')).toBeNull()
    const away = parseDocument(text)
    expect(pictures(away.doc)).toHaveLength(0)
    expect(away.warnings.filter((warning) => warning.includes('late-look/')).length).toBe(named)
  })
})

describe('a set comes and goes: the way out, and the news', () => {
  it('takes back its row, its pictures and what was remembered of it; whoever listens is told both times', () => {
    const before = { themes: shapeThemes().map((theme) => theme.id), ids: packArtIds(), version: shapeThemesVersion() }
    let told = 0
    const stop = subscribeShapeThemes(() => told++)

    const giveBack = registerShapeTheme(LOOK, DRAWN)
    expect(told).toBe(1)
    expect(shapeThemesVersion()).toBe(before.version + 1)
    // After the sets of the app and before Classic, which stays last.
    expect(shapeThemes().map((theme) => theme.id)).toEqual([...before.themes.slice(0, -1), LOOK.id, 'classic'])
    expect(packArtIds().filter((id) => id.startsWith('x-look/'))).toEqual(['x-look/always-on-agent', 'x-look/task-board'])
    expect(packArtwork('x-look/task-board')?.bodyFill).toBe('#0b3d92')

    giveBack()
    expect(told).toBe(2)
    expect(shapeThemesVersion()).toBe(before.version + 2)
    expect(shapeThemes().map((theme) => theme.id)).toEqual(before.themes)
    expect(packArtIds()).toEqual(before.ids)
    expect(packArtwork('x-look/task-board')).toBe(packArtwork('tiles/task-board'))

    // Taking back twice is taking back once.
    giveBack()
    expect(told).toBe(2)
    expect(shapeThemes().map((theme) => theme.id)).toEqual(before.themes)
    stop()
    registerShapeTheme(LOOK, {})()
    expect(told).toBe(2)
  })

  it('a second call adds pictures to the set that is there, and takes back only those', () => {
    const whole = registerShapeTheme(LOOK, DRAWN)
    const more = registerShapeTheme(LOOK, { inbox: own('#0b3d93'), 'task-board': own('#0b3d94') })
    expect(shapeThemes().filter((theme) => theme.id === LOOK.id)).toHaveLength(1)
    expect(packArtwork('x-look/inbox')?.bodyFill).toBe('#0b3d93')
    expect(packArtwork('x-look/task-board')?.bodyFill).toBe('#0b3d94')
    more()
    expect(isShapeTheme(LOOK.id)).toBe(true)
    expect(packArtwork('x-look/inbox')).toBe(packArtwork('tiles/inbox'))
    expect(packArtwork('x-look/task-board')?.bodyFill).toBe('#0b3d92')
    expect(packArtwork('x-look/always-on-agent')?.bodyFill).toBe('#0b3d91')
    whole()
    expect(isShapeTheme(LOOK.id)).toBe(false)
    expect(packArtIds().filter((id) => id.startsWith('x-look/'))).toEqual([])
  })

  it('a set that brings a maker is drawn by it wherever it has no picture of its own, never by Icon tiles', () => {
    const made = (concept: string) =>
      conceptById(concept) && conceptById(concept)?.kind !== 'zone'
        ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 90"><rect x="1" y="1" width="88" height="88" fill="#0b3d91" data-role="body"/></svg>`
        : null
    const giveBack = registerShapeTheme(LOOK, DRAWN, made)
    expect(packArtwork('x-look/inbox')?.width).toBe(90)
    expect(packArtwork('x-look/inbox')).not.toBe(packArtwork('tiles/inbox'))
    expect(packArtwork('x-look/database')?.bodyFill).toBe('#0b3d91')
    // Its own picture still comes first, and a maker's own picture before both.
    expect(packArtwork('x-look/always-on-agent')?.width).toBe(150)
    expect(packArtwork('x-look/bedrock')).toBe(packArtwork('tiles/bedrock'))
    expect(themeArtId('x-look', 'no-such-concept')).toBeNull()
    giveBack()
    expect(packArtwork('x-look/inbox')).toBe(packArtwork('tiles/inbox'))
  })

  it('Classic is no set of pictures: registering it does nothing and gives nothing to take back', () => {
    const version = shapeThemesVersion()
    const giveBack = registerShapeTheme({ id: 'classic', name: 'Other', description: '' }, { inbox: own('#000000') })
    giveBack()
    expect(shapeThemesVersion()).toBe(version)
    expect(shapeThemes().at(-1)).toEqual({ id: 'classic', name: 'Classic shapes', description: 'Plain boxes, diamonds, clouds and cylinders.' })
    expect(packArtwork('classic/inbox')).toBeNull()
  })
})

describe('a set from outside at rest: given back while the app runs, what it said of each concept stays known', () => {
  /** A maker as a grammar is one: a picture for every concept that is no zone, in a box of its own. */
  const made = (concept: string) =>
    conceptById(concept) && conceptById(concept)?.kind !== 'zone'
      ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 90"><rect x="1" y="1" width="88" height="88" fill="#0b3d95" data-role="body"/></svg>`
      : null

  it('is not drawn, and still gives a new shape the box and the body colour the set gives it', () => {
    const giveBack = registerShapeTheme(LOOK, DRAWN, made)
    // With the set there the look is what is drawn.
    expect(lookArtwork('x-look/always-on-agent')).toBe(packArtwork('x-look/always-on-agent'))
    giveBack()
    expect(packArtwork('x-look/always-on-agent')).toBe(packArtwork('tiles/always-on-agent'))
    expect(packArtwork('x-look/inbox')).toBe(packArtwork('tiles/inbox'))
    // Its own picture, and its maker's for what it did not draw.
    expect(lookArtwork('x-look/always-on-agent')).toMatchObject({ width: 150, depth: 70, height: 30, bodyFill: '#0b3d91' })
    expect(lookArtwork('x-look/inbox')).toMatchObject({ width: 90, depth: 90, bodyFill: '#0b3d95' })
    // One object for one concept, however often it is asked.
    expect(lookArtwork('x-look/inbox')).toBe(lookArtwork('x-look/inbox'))
    // A maker's own picture comes first, as everywhere; a zone and an id that is no concept have no picture.
    expect(lookArtwork('x-look/bedrock')).toBe(packArtwork('tiles/bedrock'))
    expect(lookArtwork('x-look/no-such-concept')).toBeNull()
    expect(lookArtwork(null)).toBeNull()
  })

  it('is forgotten the moment the set comes again: the look is what the set says then', () => {
    registerShapeTheme(LOOK, DRAWN, made)()
    const giveBack = registerShapeTheme(LOOK, { 'always-on-agent': own('#0b3d96') })
    expect(lookArtwork('x-look/always-on-agent')?.bodyFill).toBe('#0b3d96')
    expect(lookArtwork('x-look/inbox')).toBe(packArtwork('tiles/inbox'))
    giveBack()
    // At rest again, as it was given back this time: no maker, so Icon tiles' look for what it did not draw.
    expect(lookArtwork('x-look/always-on-agent')?.bodyFill).toBe('#0b3d96')
    expect(lookArtwork('x-look/inbox')).toBe(packArtwork('tiles/inbox'))
  })

  it('knows nothing of a set that was never here, and is what is drawn for every other id', () => {
    expect(lookArtwork('x-never-here/inbox')).toBe(packArtwork('tiles/inbox'))
    for (const id of ['tiles/inbox', 'notation/agent', 'classic/inbox', 'no-set/inbox']) expect(lookArtwork(id), id).toBe(packArtwork(id))
    // A set whose id does not begin "x-" does not rest: taken back, it is gone as before.
    registerShapeTheme({ id: 'late', name: 'Late', description: '' }, { inbox: own('#0b3d97') })()
    expect(lookArtwork('late/inbox')).toBeNull()
  })
})

describe('the eight sets come in through the same call', () => {
  it('and the list is to the letter what it was: the eight in the manifests\' order, Classic last', () => {
    expect(shapeThemes().map((theme) => theme.id)).toEqual(['tiles', 'notation', 'schematic', 'slate', 'pictograms', 'factory-floor', 'silhouettes', 'hand-drawn', 'classic'])
    expect(shapeThemes().map((theme) => theme.name)).toEqual([
      'Icon tiles', 'Notation', 'Schematic', 'Slate', 'Pictograms', 'Factory floor', 'Silhouettes', 'Hand-drawn', 'Classic shapes',
    ])
    // Icon tiles holds more files than every other set; four of a set's are never shown (AWS's own picture is drawn in their place).
    const ids = packArtIds()
    for (const theme of shapeThemes().slice(0, -1)) expect(ids.filter((id) => id.startsWith(`${theme.id}/`)), theme.id).toHaveLength(picturesShownBy(theme.id))
    expect(ids).toHaveLength(picturesShownByAll(shapeThemes().slice(0, -1).map((theme) => theme.id)))
  })
})

/**
 * "The drawing stays IN its set while the set is away" stands on ONE line of src/model/themes.ts: `shapeThemeOf`
 * answers a set from outside as itself, there or not.
 */
describe('the shape theme a document is drawn in', () => {
  const drawnIn = (shapeTheme: unknown): string => shapeThemeOf({ ...reference(), settings: { ...reference().settings, shapeTheme: shapeTheme as string } })

  it('is answered as ever for every id that does not begin "x-": itself when the set is there, Classic when it is not', () => {
    for (const theme of shapeThemes()) expect(drawnIn(theme.id), theme.id).toBe(theme.id)
    for (const id of ['late-look', 'no-such-theme', 'next', 'X-look', 'x', 'x-', 'x-Look', 'x--look', 'ax-look', `x-${'a'.repeat(31)}`, '', undefined, null, 7]) {
      expect(drawnIn(id), String(id)).toBe('classic')
    }
    const giveBack = registerShapeTheme({ id: 'late-look', name: 'Late', description: '' }, {})
    expect(drawnIn('late-look')).toBe('late-look')
    giveBack()
    expect(drawnIn('late-look')).toBe('classic')
  })

  it('is the set itself for a set from outside, there or not', () => {
    expect(drawnIn('x-look')).toBe('x-look')
    const giveBack = registerShapeTheme(LOOK, DRAWN)
    expect(drawnIn('x-look')).toBe('x-look')
    giveBack()
    expect(drawnIn('x-look')).toBe('x-look')
  })
})

describe('a drawing stays in its set while the set is away', () => {
  /** The reference in the set, read again once the set was given back: the set is at rest in this process. */
  function away(): ArchDocument {
    const giveBack = registerShapeTheme(LOOK, DRAWN)
    const text = serializeDocument(applyShapeTheme(reference(), LOOK.id))
    giveBack()
    return parseDocument(text).doc
  }
  /** The same file as a machine reads it that never had the set: it names a set this process knows nothing of. */
  const ELSEWHERE = 'x-elsewhere'
  function fromElsewhere(): ArchDocument {
    const giveBack = registerShapeTheme(LOOK, DRAWN)
    const text = serializeDocument(applyShapeTheme(reference(), LOOK.id)).replaceAll(LOOK.id, ELSEWHERE)
    giveBack()
    return parseDocument(text).doc
  }

  it('says so: the document\'s shape theme is the set, to the agent too', () => {
    const doc = away()
    expect(shapeThemeOf(doc)).toBe(LOOK.id)
    expect(describeDocument(doc)).toContain('shape theme x-look')
  })

  it('a shape added meanwhile, by the store and by a script, names the set and shows the stand-in; 44 of 44 show the set\'s own when it is back', () => {
    const doc = away()
    useDoc.getState().setDocument(doc)
    const layerId = doc.layers[0].id
    const byStore = useDoc.getState().addNode({ concept: 'task-board', layerId })
    const stored = useDoc.getState().doc.nodes[byStore]
    expect(stored).toMatchObject({ kind: 'art', art: 'x-look/task-board' })
    expect(packArtwork(stored.art)).toBe(packArtwork('tiles/task-board'))
    // The set rests: the shape is as large and of the colour the set gives it, so it is whole when the set is back.
    expect({ size: stored.size, fill: stored.style.fill }).toEqual({ size: { width: 150, depth: 70, height: 30 }, fill: '#0b3d92' })

    const scripted = applyOps(doc, [{ op: 'addShape', concept: 'always-on-agent', id: 'added-by-script' }]).doc
    expect(scripted.nodes['added-by-script']).toMatchObject({ kind: 'art', art: 'x-look/always-on-agent', size: { width: 150, depth: 70, height: 30 } })
    expect(scripted.nodes['added-by-script'].style.fill).toBe('#0b3d91')
    expect(inSet(scripted, LOOK.id)).toHaveLength(44)

    const giveBack = registerShapeTheme(LOOK, DRAWN)
    for (const node of inSet(scripted, LOOK.id)) expect(packArtwork(node.art), node.art).not.toBeNull()
    expect(packArtwork(scripted.nodes['added-by-script'].art)?.width).toBe(150)
    expect(packArtwork(useDoc.getState().doc.nodes[byStore].art)?.bodyFill).toBe('#0b3d92')
    giveBack()
  })

  it('another shape theme is chosen in one step, and the way back is whole', () => {
    const doc = away()
    const notation = applyShapeTheme(doc, 'notation')
    expect(notation.settings.shapeTheme).toBe('notation')
    expect(inSet(notation, 'notation')).toHaveLength(43)
    expect(inSet(notation, LOOK.id)).toHaveLength(0)
    // Back, with the set still away: the one restyle steps into a set from outside as `shapeThemeOf` reads it,
    // there or not, and with the set at rest every shape is what it was. So what an agent is told of an undo
    // into a set that is away is one line.
    const back = applyShapeTheme(notation, 'x-look')
    expect(back.settings.shapeTheme).toBe(LOOK.id)
    expect(looks(back)).toEqual(looks(doc))
    expect(describeChanges(notation, doc)).toEqual(['shape theme is now x-look'])
    // A set that is not from outside and is not there is still answered with Classic.
    expect(applyShapeTheme(notation, 'no-such-theme').settings.shapeTheme).toBe('classic')
    // A person's way back to the set while it is away is undo (the store's history keeps the document as it was).
    useDoc.getState().setDocument(doc)
    useDoc.getState().setShapeTheme('notation')
    expect(inSet(useDoc.getState().doc, 'notation')).toHaveLength(43)
    useDoc.getState().undo()
    expect(looks(useDoc.getState().doc)).toEqual(looks(doc))
    expect(useDoc.getState().doc.settings.shapeTheme).toBe(LOOK.id)
  })

  it('a step to another theme while the set rests is to the letter what it is with the set there', () => {
    const doc = away()
    const agent = Object.values(doc.nodes).find((node) => node.concept === 'always-on-agent') as NodeItem
    const own = createNode({ concept: 'always-on-agent', theme: 'notation', layerId: agent.layerId })
    // The set's own look is known while it rests: the shape (150 wide, the set's blue) is Notation's own.
    const restyled = applyShapeTheme(doc, 'notation').nodes[agent.id]
    expect(agent).toMatchObject({ size: { width: 150 }, style: { fill: '#0b3d91' } })
    expect({ size: restyled.size, fill: restyled.style.fill }).toEqual({ size: own.size, fill: own.style.fill })
  })

  it('of a set that was never in this app nothing is known: a new shape goes by the stand-in, and a step to another theme scales nothing by it', () => {
    const doc = fromElsewhere()
    expect(inSet(doc, ELSEWHERE)).toHaveLength(43)
    expect(isUnknownSet(ELSEWHERE)).toBe(true)
    const agent = Object.values(doc.nodes).find((node) => node.concept === 'always-on-agent') as NodeItem
    const concept = conceptById('always-on-agent')!
    const standIn = conceptLook(concept, ELSEWHERE)
    // A shape added meanwhile names the set and has Icon tiles' size and colour: nothing is guessed.
    expect(standIn.art).toBe(`${ELSEWHERE}/always-on-agent`)
    expect({ size: standIn.size, fill: standIn.style.fill }).toEqual({ size: conceptLook(concept, 'tiles').size, fill: conceptLook(concept, 'tiles').style.fill })
    // The step: every shape keeps the size it has, and takes Notation's picture and
    // Notation's colour: the set's blue is never kept as if a person had chosen it.
    const notation = applyShapeTheme(doc, 'notation')
    expect(inSet(notation, 'notation')).toHaveLength(43)
    for (const node of inSet(notation, 'notation')) {
      expect(node.size, node.id).toEqual(doc.nodes[node.id].size)
      expect(node.style.fill, node.id).toBe(createNode({ concept: node.concept, theme: 'notation', layerId: node.layerId }).style.fill)
    }
    expect(agent.style.fill).toBe('#0b3d91')
    expect(notation.nodes[agent.id]).toMatchObject({ size: { width: 150 }, art: 'notation/always-on-agent' })
  })

  it('a paper the set had before is the set\'s colour still: a step to another theme never paints the new theme with it', () => {
    const doc = away()
    const agent = Object.values(doc.nodes).find((node) => node.concept === 'always-on-agent') as NodeItem
    const own = createNode({ concept: 'always-on-agent', theme: 'notation', layerId: agent.layerId })
    const wearing = (fill: string): ArchDocument => ({ ...doc, nodes: { ...doc.nodes, [agent.id]: { ...agent, style: { ...agent.style, fill } } } })
    const FORMER = '#7a1f5c'
    // A colour nobody knows is the person's own, and is kept (as ever).
    expect(applyShapeTheme(wearing(FORMER), 'notation').nodes[agent.id].style.fill).toBe(FORMER)
    // Said as a paper the set had (its taker says them from what the shelf keeps): the set's default, in any case of letters.
    setFormerFills(LOOK.id, [FORMER])
    expect(isFormerFill(LOOK.id, FORMER.toUpperCase())).toBe(true)
    expect(applyShapeTheme(wearing(FORMER.toUpperCase()), 'notation').nodes[agent.id].style.fill).toBe(own.style.fill)
    // Another colour is still the person's own.
    expect(applyShapeTheme(wearing('#ff00aa'), 'notation').nodes[agent.id].style.fill).toBe('#ff00aa')
    setFormerFills(LOOK.id, [])
    expect(isFormerFill(LOOK.id, FORMER)).toBe(false)
  })

  it('with the set there the step finds the set\'s own look: the shape is Notation\'s own to the letter', () => {
    const doc = away()
    const agent = Object.values(doc.nodes).find((node) => node.concept === 'always-on-agent') as NodeItem
    // The same step with the set there: the set's own look is found, and the shape is Notation's own to the letter.
    const giveBack = registerShapeTheme(LOOK, DRAWN)
    const whole = applyShapeTheme(doc, 'notation').nodes[agent.id]
    const own = createNode({ concept: 'always-on-agent', theme: 'notation', layerId: agent.layerId })
    expect(whole.size).toEqual(own.size)
    expect(whole.style.fill).toBe(own.style.fill)
    giveBack()
  })
})
