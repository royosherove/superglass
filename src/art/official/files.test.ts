import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { conceptById } from '../../model/defaults'
import { parseArtwork, serializeArtwork } from '../parse'
import { loadOfficialArt, officialConceptIds, packArtwork } from '../registry'
import type { OfficialIndex } from './loader'

/**
 * The official pictures as they are committed (scripts/aws-icons.mjs writes them; `--check` holds them to the
 * package, which is not in the tree). This holds the files alone: each is artwork exactly as the format writes
 * it, the square is its body in the colour the index says, and the registry hands it out with no body.
 * Every picture is read once here, not once a theme.
 */

const at = (name: string) => fileURLToPath(new URL(`../../../builtin/aws/official/${name}`, import.meta.url))
const index = JSON.parse(readFileSync(at('index.json'), 'utf8')) as OfficialIndex
const filesOf = (set: 'first' | 'rest') => readdirSync(at(set)).filter((name) => name.endsWith('.svg')).sort()
const ids = Object.keys(index.pictures)
/** What the converter is told of who carries whose picture: it writes the index from this. */
const table = JSON.parse(readFileSync(fileURLToPath(new URL('../../../scripts/aws-icons.table.json', import.meta.url)), 'utf8')) as { carries: Record<string, string> }

describe('the index of the official pictures', () => {
  it('names 303 pictures of the release of 31 July 2026 (302 service icons and AWS’s icon of AWS Context): 76 the first paint waits for, 227 that come later', () => {
    expect(index.release).toBe('2026-07-31')
    expect(ids).toHaveLength(303)
    expect(ids.filter((id) => index.pictures[id].first)).toHaveLength(76)
    expect(filesOf('first')).toEqual(ids.filter((id) => index.pictures[id].first).map((id) => `${id}.svg`).sort())
    expect(filesOf('rest')).toEqual(ids.filter((id) => !index.pictures[id].first).map((id) => `${id}.svg`).sort())
    for (const id of ids) {
      expect(id, id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(index.pictures[id].colour, id).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it('holds nothing but the three folders of pictures, the index and the notice', () => {
    expect(readdirSync(at('.')).sort()).toEqual(['NOTICE.md', 'first', 'index.json', 'resources', 'rest'])
    for (const set of ['first', 'rest', 'resources']) expect(readdirSync(at(set)).filter((name) => !name.endsWith('.svg')), set).toEqual([])
  })

  it('gives every concept that has no picture of its own the picture of its service, a part of AWS Continuum that of the part that has one, and the two parts whose sign is not here that of their service', () => {
    const carriers = Object.keys(index.carries)
    expect(carriers).toHaveLength(51)
    for (const concept of carriers) {
      expect(ids, concept).toContain(index.carries[concept])
      expect(ids, concept).not.toContain(concept)
    }
    expect(index.carries['sagemaker-endpoint']).toBe('aws-sagemaker-ai')
    expect(index.carries['aws-bedrock-agentcore-runtime']).toBe('aws-bedrock-agentcore')
    expect(index.carries['aws-bedrock-anthropic-claude']).toBe('bedrock')
    expect(index.carries['aws-continuum-threats']).toBe('aws-security-agent')
    expect(index.carries['aws-res-direct-connect-gateway']).toBe('aws-direct-connect')
    expect(index.carries['aws-res-simple-storage-service-s3-express-one-zone']).toBe('aws-simple-storage-service')
    expect(officialConceptIds()).toEqual([...ids, ...carriers].sort())
    // The two services the catalogue had before keep its ids: there is no second concept for either.
    expect(ids).toContain('bedrock')
    expect(ids).toContain('codepipeline')
    expect(ids).not.toContain('aws-bedrock')
    expect(ids).not.toContain('aws-codepipeline')
  })

  it('names the carriers of the table the converter reads, each with the same picture, in the order the converter writes them', () => {
    expect(index.carries).toEqual(table.carries)
    expect(Object.keys(index.carries)).toEqual(Object.keys(table.carries).sort())
  })
})

/** The signs that AWS draws with more than one path. */
const SIGN_PATHS: Readonly<Record<string, number>> = { 'aws-app-studio': 2, 'aws-context': 3 }

describe('each official picture, as its file', () => {
  beforeAll(() => loadOfficialArt())

  it('is artwork exactly as the format writes it: 100 by 100 by 20, the square its body in the colour of the index, the sign white', () => {
    for (const id of ids) {
      const row = index.pictures[id]
      const text = readFileSync(at(`${row.first ? 'first' : 'rest'}/${id}.svg`), 'utf8')
      const { artwork, problems } = parseArtwork(text)
      expect(problems, id).toEqual([])
      expect(artwork, id).not.toBeNull()
      const art = artwork!
      // Read back as itself.
      expect(serializeArtwork(art), id).toBe(text)
      expect([art.width, art.depth, art.height, art.label], id).toEqual([100, 100, 20, 'below'])
      // The square, whole, in AWS's colour, and the one element that is the body.
      const [square, ...sign] = art.elements
      expect(square, id).toMatchObject({ tag: 'rect', geometry: { x: '0', y: '0', width: '100', height: '100' }, fill: row.colour, role: 'body', stroke: null })
      expect(art.bodyFill, id).toBe(row.colour)
      // The sign: one path (AWS App Studio's is two, AWS Context's three), white, with no stroke, inside the square.
      expect(sign.length, id).toBe(SIGN_PATHS[id] ?? 1)
      for (const path of sign) {
        expect(path, id).toMatchObject({ tag: 'path', fill: '#ffffff', role: 'detail', stroke: null, opacity: 1, raise: null })
        const d = path.geometry.d
        // Absolute commands and plain numbers of three decimals at the most: nothing else was written.
        expect(/^M[MLCZHV0-9. ]+$/.test(d), id).toBe(true)
        expect(/\.\d{4}/.test(d), id).toBe(false)
        const numbers = d.split(/[MLCZHV ]+/).filter(Boolean).map(Number)
        expect(numbers.every((n) => n >= 0 && n <= 100), id).toBe(true)
      }
      // The rules the checker of the shape themes holds a picture to (scripts/art-check.mjs).
      expect(text, id).toContain('data-role="body"')
      expect(/<\s*(g|text|defs|use|style|image|linearGradient|radialGradient|clipPath|mask|filter)\b/i.test(text), id).toBe(false)
      expect(/\btransform\s*=/.test(text), id).toBe(false)
      expect(text.length, id).toBeLessThanOrEqual(12_000)
    }
  })

  it('is handed out by the registry with no body, the same picture otherwise, and its colour as what a new shape starts with', () => {
    for (const id of ids) {
      const row = index.pictures[id]
      const text = readFileSync(at(`${row.first ? 'first' : 'rest'}/${id}.svg`), 'utf8')
      const file = parseArtwork(text).artwork!
      const handed = packArtwork(`tiles/${id}`)
      expect(handed, id).not.toBeNull()
      expect(handed!.elements.map((e) => e.role), id).toEqual(file.elements.map(() => 'detail'))
      expect(handed!.bodyFill, id).toBe(row.colour)
      expect({ ...handed!, elements: handed!.elements.map((e) => ({ ...e, role: undefined })) }, id).toEqual({
        ...file,
        elements: file.elements.map((e) => ({ ...e, role: undefined })),
      })
    }
  })

  it('hands a concept that carries a picture the very picture it carries', () => {
    const carriers = Object.keys(index.carries)
    expect(carriers.length).toBeGreaterThan(0)
    for (const concept of carriers) {
      const carried = packArtwork(`tiles/${index.carries[concept]}`)
      expect(carried, concept).not.toBeNull()
      expect(packArtwork(`tiles/${concept}`), concept).toEqual(carried)
    }
    expect(packArtwork('tiles/aws-res-direct-connect-gateway')?.bodyFill).toBe(index.pictures['aws-direct-connect'].colour)
    expect(packArtwork('tiles/aws-res-simple-storage-service-s3-express-one-zone')?.bodyFill).toBe(index.pictures['aws-simple-storage-service'].colour)
  })
})

describe('the notice beside the pictures', () => {
  // As one line of text: the marks of a quotation and the breaks of its lines are not AWS's words.
  const notice = readFileSync(at('NOTICE.md'), 'utf8').replace(/^> ?/gm, '').replace(/\s+/g, ' ')

  it('names both sources by their sha256 and holds both of AWS\'s sentences and its DO and DON\'T to the letter', () => {
    expect(notice).toContain('`Icon-package_07312026.zip` | 31 July 2026 | `d2d166c453526471749d520e0db022c459abef759d2946cf2dd1d1c992dc6526`')
    expect(notice).toContain('`Microsoft-PPTx-toolkits_07312026.zip` | 31 July 2026 | `49b19b5cc99e813453be67fc2389a8abce115d7a3261c75698e62cefe4918221`')
    expect(notice).toContain('AWS Architecture Icons. © Amazon Web Services, Inc. or its affiliates. All rights reserved.')
    expect(notice).toContain('We allow customers and partners to use these toolkits and assets to create architecture diagrams.')
    expect(notice).toContain(
      'Customers and partners can use AWS icons to create architecture diagrams. The icons are basic in design so that you can incorporate them directly into your whitepapers, presentations, datasheets, posters, or any technical material that you want.',
    )
    expect(notice).toContain('DO: Use icons at their predefined size, color and format in diagrams.')
    expect(notice).toContain("DON'T: Crop service icons. Flip or rotate icons. Change icon shapes.")
  })

  it('says of colour what the app does: AWS\'s colours until a person chooses their own, by its own rule, and "As drawn" gives them back', () => {
    expect(notice).toContain("An AWS icon is drawn in AWS's colours (the square in the colour of its category, the sign white)")
    expect(notice).toContain('until a person chooses colours of their own for that shape')
    expect(notice).toContain('A fill colour alone repaints nothing')
    expect(notice).toContain("That is this project's own decision; AWS's sentence above stands as AWS wrote it.")
    expect(notice).toContain('"As drawn" gives an icon AWS\'s colours back.')
    expect(notice).not.toContain('never repainted')
  })

  it('says of names what the catalogue does: a short form after the word “AWS”, which is the app’s wording and not AWS’s, and the three the catalogue had before are labelled as it says', () => {
    // The three AWS concepts the catalogue had before AWS's icons are named by the labels they have today: its
    // two services in the same wording as the others, the SageMaker endpoint as it was. Whoever changes one
    // changes the notice with it.
    expect(notice).toContain("the service's usual short form after the word")
    expect(notice).toContain("the concept's name is the service's whole name, worded the same way")
    // AWS announced no rename; the notice says whose wording it is.
    expect(notice).toContain('"AWS" for the vendor\'s word is this app\'s wording')
    expect(notice).toContain("still finds a service by AWS's own name")
    // A resource icon is worded with its service: the notice's example is the catalogue's name of the bucket.
    expect(notice).toContain(`A resource icon is named after its service in the same wording ("${conceptById('aws-res-simple-storage-service-bucket')!.name}")`)
    expect(['bedrock', 'codepipeline', 'sagemaker-endpoint'].map((id) => conceptById(id)!.label)).toEqual(['AWS Bedrock', 'AWS CodePipeline', 'SageMaker endpoint'])
    for (const id of ['bedrock', 'codepipeline', 'sagemaker-endpoint']) expect(notice, id).toContain(`"${conceptById(id)!.label}"`)
    expect(notice).not.toContain('is named as AWS names the service')
  })
})
