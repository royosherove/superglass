import { describe, expect, it } from 'vitest'
import { packArtwork, shapeThemes, themeArtId } from '../art/registry'
import { conceptById, SHIPPED_PACKS } from './defaults'

/**
 * The interfaces of Kiro and the products of Strands, as their own sites name them (kiro.dev, strandsagents.com),
 * are shapes of the catalogue. Each stands in the group of the concept it is most like, with that concept's kind
 * and size. Icon tiles has drawn a picture for each; in the seven other sets each wears the picture of that
 * concept (src/art/wears.ts).
 */
const SHAPES: Record<string, { name: string; like: string }> = {
  'kiro-mobile': { name: 'Kiro Mobile', like: 'kiro-web' },
  'kiro-crew': { name: 'Kiro Crew', like: 'kiro-ide' },
  'kiro-vscode': { name: 'Kiro for VS Code', like: 'vscode-copilot' },
  'kiro-acp': { name: 'Kiro in an ACP editor', like: 'ide' },
  'strands-harness': { name: 'Strands Harness', like: 'terminal-agent' },
  'strands-harness-sdk': { name: 'Strands Harness SDK', like: 'terminal-agent' },
  'strands-decider': { name: 'Strands Decider', like: 'decision-model' },
  'strands-stash': { name: 'Strands Stash', like: 'file-context' },
  'strands-shell': { name: 'Strands Shell', like: 'mcp-server' },
  'strands-evals': { name: 'Strands Evals', like: 'evals' },
  'strands-box': { name: 'Strands Box', like: 'sandbox' },
  'kiro-headless': { name: 'Kiro headless', like: 'kiro-cli' },
  'strands-labs': { name: 'Strands Labs', like: 'plugin' },
  'strands-factory': { name: 'Strands Factory', like: 'cloud-session' },
}
const IDS = Object.keys(SHAPES)
/** Those a set draws a picture for: all but Strands Box, a region. */
const DRAWN = IDS.filter((id) => id !== 'strands-box')
const SETS = shapeThemes().filter((theme) => theme.id !== 'classic')

describe('the shapes of Kiro and Strands', () => {
  it('are in the catalogue under the names their makers give them, each with a hint', () => {
    expect(IDS.map((id) => conceptById(id)?.name)).toEqual(IDS.map((id) => SHAPES[id].name))
    for (const id of IDS) expect(conceptById(id)?.hint, id).toMatch(/^[A-Z].{20,}[a-z]$/)
  })

  it('stand in the group of the concept each is most like, with its kind and its size', () => {
    for (const id of IDS) {
      const like = conceptById(SHAPES[id].like)!
      expect({ group: conceptById(id)?.group, kind: conceptById(id)?.kind, size: conceptById(id)?.size }, id).toEqual({ group: like.group, kind: like.kind, size: like.size })
    }
  })

  it('flow in a run as the concept each is most like does', () => {
    for (const id of IDS) expect(conceptById(id)?.sim, id).toEqual(conceptById(SHAPES[id].like)?.sim)
  })

  it('hold Strands Labs, Strands Factory and Kiro headless as files of the packs that come with the app', () => {
    const files = SHIPPED_PACKS.flatMap((pack) => pack.shapes.map((shape) => `${pack.name}: ${shape.id}`))
    expect(files).toEqual(expect.arrayContaining(['Kiro: kiro-headless', 'Strands: strands-factory', 'Strands: strands-labs']))
  })
})

describe('the pictures of the shapes of Kiro and Strands', () => {
  it('are their own in Icon tiles, each in its shape\'s colour, and in the seven other sets the set\'s picture of the concept each is most like', () => {
    expect(SETS).toHaveLength(8)
    for (const set of SETS) {
      for (const id of DRAWN) {
        const picture = packArtwork(`${set.id}/${id}`)
        expect(picture, `${set.id}/${id}`).not.toBeNull()
        if (set.id === 'tiles') expect(picture?.bodyFill, id).toBe(conceptById(id)?.style?.fill)
        else expect(picture, `${set.id}/${id}`).toEqual(packArtwork(`${set.id}/${SHAPES[id].like}`))
      }
    }
  })

  it('are told apart in Icon tiles: no two of them are one picture, and none is the picture of the concept it is most like', () => {
    expect(new Set(DRAWN.map((id) => JSON.stringify(packArtwork(`tiles/${id}`)))).size).toBe(DRAWN.length)
    for (const id of DRAWN) expect(packArtwork(`tiles/${id}`), id).not.toEqual(packArtwork(`tiles/${SHAPES[id].like}`))
  })

  it('are none for Strands Box, which stays a region in every set as a sandbox does', () => {
    expect(conceptById('strands-box')?.kind).toBe('zone')
    for (const set of SETS) expect(themeArtId(set.id, 'strands-box'), set.id).toBeNull()
  })
})
