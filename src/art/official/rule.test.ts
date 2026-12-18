import { describe, expect, it } from 'vitest'
import { rasteriseArtwork } from '../../export/flat/artRaster'
import { conceptById, conceptLook, createDocument, createNode } from '../../model/defaults'
import { applyShapeTheme } from '../../model/themes'
import { parseDocument, serializeDocument } from '../../model/validate'
import { artOutlines } from '../../scene/nodes/artOutline'
import { paintedArtwork } from '../painted'
import { parseArtwork } from '../parse'
import { artworkFor, CLASSIC_THEME, isOfficialArt, packArtIds, packArtwork, registerShapeTheme, shapeThemes, themeArtId } from '../registry'
import { buildRelief } from '../relief'
import { artSvg } from '../svg'
import { filesOfSet } from '../testing/setFiles'
import { picturesShownByAll } from '../testing/setSizes'

/**
 * The one rule (the head of ../registry.ts): in a shape theme that is there and is not Classic, a concept that
 * has an official picture is drawn with it, whatever the theme's own folder holds; its art name stays
 * "<theme>/<concept id>". And an official picture has no body: a shape's fill colour does nothing to it.
 */

// What the eight themes hold, asked before this file registers a theme of its own.
const BUILT_IN = packArtIds()
const PICTURE_THEMES = shapeThemes().filter((t) => t.id !== CLASSIC_THEME).map((t) => t.id)

const own = (fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect x="8" y="8" width="80" height="80" fill="${fill}" data-role="body"/></svg>`

// A theme that is brought in at run time and has drawn Bedrock and an inbox its own way.
registerShapeTheme({ id: 'official-late', name: 'Late', description: '' }, { bedrock: own('#112233'), inbox: own('#445566') })

const AWS_TEAL = '#01a88d'
const OLD_ORANGE = '#ff9900'

describe('a concept that has an official picture', () => {
  it('is drawn with one and the same picture in every picture theme, and in a theme brought in later', () => {
    expect(PICTURE_THEMES).toEqual(['tiles', 'notation', 'schematic', 'slate', 'pictograms', 'factory-floor', 'silhouettes', 'hand-drawn'])
    for (const concept of ['bedrock', 'codepipeline', 'sagemaker-endpoint', 'aws-bedrock-agentcore']) {
      const picture = packArtwork(`tiles/${concept}`)
      expect(picture, concept).not.toBeNull()
      for (const theme of [...PICTURE_THEMES, 'official-late']) {
        expect(themeArtId(theme, concept), `${theme}/${concept}`).toBe(`${theme}/${concept}`)
        expect(isOfficialArt(`${theme}/${concept}`), `${theme}/${concept}`).toBe(true)
        // The same object, not an equal one: one parse, one footprint, one geometry.
        expect(packArtwork(`${theme}/${concept}`), `${theme}/${concept}`).toBe(picture)
      }
    }
    expect(packArtwork('tiles/bedrock')?.bodyFill).toBe(AWS_TEAL)
    expect(packArtwork('tiles/codepipeline')?.bodyFill).toBe('#c925d1')
    // What the late theme drew of Bedrock is never shown; what it drew of an inbox is.
    expect(packArtwork('official-late/inbox')?.bodyFill).toBe('#445566')
  })

  it('shares its picture with every concept that carries it: a part is drawn with its service\'s icon', () => {
    expect(packArtwork('slate/sagemaker-endpoint')).toBe(packArtwork('tiles/aws-sagemaker-ai'))
    expect(packArtwork('pictograms/aws-bedrock-agentcore-runtime')).toBe(packArtwork('tiles/aws-bedrock-agentcore'))
    expect(packArtwork('notation/aws-bedrock-anthropic-claude')).toBe(packArtwork('tiles/bedrock'))
    expect(packArtwork('tiles/bedrock')).not.toBe(packArtwork('tiles/aws-bedrock-agentcore'))
  })

  it('has none in Classic, nor in a theme that is not there', () => {
    for (const concept of ['bedrock', 'codepipeline', 'sagemaker-endpoint', 'aws-bedrock-agentcore']) {
      expect(themeArtId(CLASSIC_THEME, concept), concept).toBeNull()
      expect(packArtwork(`${CLASSIC_THEME}/${concept}`), concept).toBeNull()
      expect(isOfficialArt(`${CLASSIC_THEME}/${concept}`), concept).toBe(false)
      expect(themeArtId('official-no-such-theme', concept), concept).toBeNull()
      expect(packArtwork(`official-no-such-theme/${concept}`), concept).toBeNull()
      expect(isOfficialArt(`official-no-such-theme/${concept}`), concept).toBe(false)
    }
    expect(isOfficialArt(undefined)).toBe(false)
    expect(isOfficialArt(null)).toBe(false)
    expect(isOfficialArt('bedrock')).toBe(false)
  })

  it('looks the same in every picture theme: an artwork shape of 100 by 100 by 20 that starts with AWS\'s colour; in Classic it is its basic shape', () => {
    const bedrock = conceptById('bedrock')!
    for (const theme of [...PICTURE_THEMES, 'official-late']) {
      expect(conceptLook(bedrock, theme), theme).toMatchObject({
        kind: 'art',
        art: `${theme}/bedrock`,
        size: { width: 100, depth: 100, height: 20 },
        style: { fill: AWS_TEAL },
      })
    }
    expect(conceptLook(bedrock, CLASSIC_THEME)).toMatchObject({ kind: 'roundedBox', style: { fill: '#ff9a3d' } })
    expect(conceptLook(bedrock, CLASSIC_THEME).art).toBeUndefined()
  })

  it('follows a change of theme: the art name is rewritten, the picture and the size stay; Classic is the basic shape and back again', () => {
    const doc = createDocument('Official')
    const layerId = doc.layers[0].id
    const first = createNode({ id: 'n', layerId, concept: 'bedrock', theme: 'tiles' })
    expect(first).toMatchObject({ kind: 'art', art: 'tiles/bedrock', size: { width: 100, depth: 100, height: 20 } })
    const tiles = { ...doc, nodes: { n: first }, settings: { ...doc.settings, shapeTheme: 'tiles' } }
    const slate = applyShapeTheme(tiles, 'slate')
    expect(slate.nodes.n).toMatchObject({ kind: 'art', art: 'slate/bedrock', size: { width: 100, depth: 100, height: 20 } })
    expect(packArtwork(slate.nodes.n.art)).toBe(packArtwork(first.art))
    const classic = applyShapeTheme(slate, CLASSIC_THEME)
    expect(classic.nodes.n.kind).toBe('roundedBox')
    expect(classic.nodes.n.art).toBeUndefined()
    const back = applyShapeTheme(classic, 'pictograms')
    expect(back.nodes.n).toMatchObject({ kind: 'art', art: 'pictograms/bedrock', size: { width: 100, depth: 100, height: 20 } })
    expect(applyShapeTheme(back, 'tiles').nodes.n).toEqual(first)
  })
})

describe('a shape\'s fill colour', () => {
  const art = packArtwork('tiles/bedrock')!

  it('finds no body in an official picture', () => {
    expect(art.elements.map((e) => e.role)).toEqual(['detail', 'detail'])
    expect(art.elements.map((e) => e.fill)).toEqual([AWS_TEAL, '#ffffff'])
  })

  it('does not repaint it in the flat picture (artSvg): a Bedrock saved with the old orange is AWS\'s teal', () => {
    const svg = artSvg(art, { fill: OLD_ORANGE })
    expect(svg).toContain(`fill="${AWS_TEAL}"`)
    expect(svg).toContain('fill="#ffffff"')
    expect(svg).not.toContain(OLD_ORANGE)
  })

  it('does not repaint it in 3D (buildRelief): the square is the tile, the white sign one step above it', () => {
    const relief = buildRelief(art, { width: 100, depth: 100, height: 20 }, OLD_ORANGE)
    expect(relief.layers.map((l) => l.color)).toEqual([AWS_TEAL, '#ffffff'])
    expect(relief.layers[0].top).toBe(20)
    expect(relief.layers[1].top).toBeGreaterThan(20)
    expect(relief.layers[1].top).toBeLessThanOrEqual(26)
  })

  it('with a mark colour it is in the person\'s two colours, flat and in 3D: the square the fill, the sign the mark\'s colour', () => {
    const bedrock = createNode({ concept: 'bedrock', theme: 'tiles', layerId: 'l', style: { fill: OLD_ORANGE, markColor: '#141b2d' } })
    const painted = paintedArtwork(bedrock)!
    const svg = artSvg(painted, { fill: bedrock.style.fill })
    expect(svg).toContain(`fill="${OLD_ORANGE}"`)
    expect(svg).toContain('fill="#141b2d"')
    expect(svg).not.toContain(AWS_TEAL)
    expect(svg).not.toContain('#ffffff')
    const relief = buildRelief(painted, bedrock.size, bedrock.style.fill)
    expect(relief.layers.map((l) => l.color)).toEqual([OLD_ORANGE, '#141b2d'])
    // The same tile: the square as tall as the shape, the sign one step above it.
    const asAws = buildRelief(art, bedrock.size, OLD_ORANGE)
    expect(relief.layers.map((l) => l.top)).toEqual(asAws.layers.map((l) => l.top))
  })

  it('is ringed once when it is selected: the one outline of its picture is the square, whatever the sign is made of', () => {
    for (const concept of ['bedrock', 'codepipeline', 'aws-bedrock-agentcore', 'aws-app-studio']) {
      const picture = packArtwork(`tiles/${concept}`)!
      const outlines = artOutlines(buildRelief(picture, { width: 100, depth: 100, height: 20 }, OLD_ORANGE))
      expect(outlines, concept).toHaveLength(1)
      const xs = outlines[0].map((p) => p.x)
      const zs = outlines[0].map((p) => p.z)
      for (const [edge, at] of [[Math.min(...xs), -50], [Math.max(...xs), 50], [Math.min(...zs), -50], [Math.max(...zs), 50]]) {
        expect(Math.abs(edge - at), concept).toBeLessThan(1.5)
      }
    }
  })

  it('does not repaint it in a picture made without a browser (rasteriseArtwork)', () => {
    const image = rasteriseArtwork(art, OLD_ORANGE, 64)
    // A corner of the square, where the sign never is.
    const at = (2 * image.width + 2) * 4
    expect([...image.data.slice(at, at + 4)]).toEqual([0x01, 0xa8, 0x8d, 255])
    const colours = new Set<string>()
    for (let i = 0; i < image.data.length; i += 4) colours.add(`${image.data[i]},${image.data[i + 1]},${image.data[i + 2]}`)
    expect(colours.has('255,153,0')).toBe(false)
    expect(colours.has('255,255,255')).toBe(true)
  })
})

describe('“AWS context”, the catalogue’s own shape of that name', () => {
  it('wears AWS’s own architecture icon of AWS Context in every picture theme, and is its cloud in Classic', () => {
    const context = conceptById('aws-context')!
    const sign = packArtwork('tiles/aws-context')
    // The icon's purple square, and its sign whole: the three white paths AWS draws it with.
    expect(sign?.bodyFill).toBe('#825cf6')
    expect(sign?.elements.map((element) => [element.tag, element.fill])).toEqual([['rect', '#825cf6'], ['path', '#ffffff'], ['path', '#ffffff'], ['path', '#ffffff']])
    for (const theme of PICTURE_THEMES) {
      expect(isOfficialArt(`${theme}/aws-context`), theme).toBe(true)
      expect(packArtwork(`${theme}/aws-context`), theme).toBe(sign)
      expect(conceptLook(context, theme), theme).toMatchObject({ kind: 'art', art: `${theme}/aws-context`, size: { width: 100, depth: 100, height: 20 } })
    }
    expect(isOfficialArt(`${CLASSIC_THEME}/aws-context`)).toBe(false)
    expect(conceptLook(context, CLASSIC_THEME)).toMatchObject({ kind: 'cloud', style: { fill: '#ff9a3d' } })
  })
})

describe('what the rule leaves alone', () => {
  it('Kiro is its theme\'s own picture: it is no service in AWS\'s package', () => {
    for (const concept of ['kiro-cli', 'kiro-ide']) {
      for (const theme of PICTURE_THEMES) {
        const id = `${theme}/${concept}`
        expect(isOfficialArt(id), id).toBe(false)
        expect(BUILT_IN, id).toContain(id)
        expect(packArtwork(id), id).toEqual(parseArtwork(filesOfSet(theme)[concept]).artwork)
      }
    }
  })

  it('the pictures a theme draws are what the eight themes show together: the 32 files the eight themes hold for the four AWS concepts of before stay in the tree and are never shown', () => {
    expect(BUILT_IN).toHaveLength(picturesShownByAll(PICTURE_THEMES))
    expect(BUILT_IN.filter((id) => isOfficialArt(id))).toEqual([])
    for (const theme of PICTURE_THEMES) {
      for (const concept of ['bedrock', 'codepipeline', 'sagemaker-endpoint', 'aws-context']) {
        expect(filesOfSet(theme)[concept], `${theme}/${concept}`).toBeDefined()
        expect(BUILT_IN, `${theme}/${concept}`).not.toContain(`${theme}/${concept}`)
      }
    }
    // A theme brought in later: its own Bedrock is not listed, its inbox is.
    expect(packArtIds()).not.toContain('official-late/bedrock')
    expect(packArtIds()).toContain('official-late/inbox')
  })
})

describe('a diagram saved before the official pictures came', () => {
  /** A Bedrock as a build of before saved it in a theme: the art name, the size and the fill of that theme's own picture. */
  const OLD: Record<string, { size: { width: number; depth: number; height: number }; fill: string }> = {
    tiles: { size: { width: 100, depth: 100, height: 20 }, fill: '#ff9900' },
    slate: { size: { width: 104, depth: 104, height: 20 }, fill: '#eab3ff' },
    pictograms: { size: { width: 114, depth: 90, height: 22 }, fill: '#ff9d2e' },
    silhouettes: { size: { width: 138, depth: 94, height: 22 }, fill: '#ff9900' },
  }

  it('opens with nothing repaired and nothing changed: the art name, the saved size, the saved fill and a rotation stay, and the picture is AWS\'s', () => {
    for (const [theme, old] of Object.entries(OLD)) {
      const doc = createDocument('Saved before')
      const layerId = doc.layers[0].id
      doc.settings.shapeTheme = theme
      const made = createNode({ id: 'aws', layerId, concept: 'bedrock', theme })
      doc.nodes.aws = { ...made, size: old.size, rotation: 30, style: { ...made.style, fill: old.fill } }
      doc.nodes.kiro = createNode({ id: 'kiro', layerId, concept: 'kiro-cli', theme, x: 300 })
      const saved = serializeDocument(doc)
      const read = parseDocument(JSON.parse(saved))
      expect(read.warnings ?? [], theme).toEqual([])
      expect(read.doc.nodes.aws, theme).toMatchObject({ kind: 'art', art: `${theme}/bedrock`, size: old.size, rotation: 30 })
      expect(read.doc.nodes.aws.style.fill, theme).toBe(old.fill)
      // The picture is fitted into the saved size, never stretched: AWS's icon, in AWS's colours.
      const art = artworkFor(read.doc.nodes.aws)!
      expect(art, theme).toBe(packArtwork('tiles/bedrock'))
      expect(artSvg(art, { fill: read.doc.nodes.aws.style.fill }), theme).not.toContain(old.fill)
      // Kiro is no service in AWS's package: it is drawn as its theme draws it, as before.
      expect(isOfficialArt(read.doc.nodes.kiro.art), theme).toBe(false)
      // Saved again, the file differs in nothing.
      expect(serializeDocument(read.doc), theme).toBe(saved)
    }
  })
})
