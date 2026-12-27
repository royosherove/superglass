import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { awsOwnWords } from '../../model/aws'
import { conceptById } from '../../model/defaults'
import { parseArtwork, serializeArtwork } from '../parse'
import { officialArtReady, packArtwork } from '../registry'
import { setOfficialResourcesLoader, setOfficialRestLoader } from './loader'
import type { OfficialIndex } from './loader'
import { RESOURCES } from './resources'
import { REST } from './rest'

/**
 * AWS's resource icons (a bucket, a Lambda function): the signs AWS draws for the parts of its services,
 * converted by scripts/aws-icons.mjs from the rows `resources` of its table. Each is a shape of the catalogue,
 * and all of them are ONE chunk of their own, which nothing fetches until one of them is asked for.
 */

const at = (name: string) => fileURLToPath(new URL(`../../../builtin/aws/official/${name}`, import.meta.url))
const index = JSON.parse(readFileSync(at('index.json'), 'utf8')) as OfficialIndex
const table = JSON.parse(readFileSync(fileURLToPath(new URL('../../../scripts/aws-icons.table.json', import.meta.url)), 'utf8')) as {
  resources: { id: string; file: string; colour: string }[]
}

const words = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
/** AWS's words for an icon, as its file is named: "Res_AWS-Lambda_Lambda-Function_48.svg" says AWS Lambda, Lambda Function. */
const saidByFile = (file: string) => words(file.slice(file.lastIndexOf('/') + 1).replace(/^Res_/, '').replace(/_48(_Light)?\.svg$/, ''))
/** The one word of the package that the catalogue spells as AWS spells the thing itself (AWS Copilot). */
const SPELLED: Record<string, string> = { copiiot: 'copilot' }

/** The two signs whose curve runs a hair past the edge of AWS's own picture (by 0.6 and 0.15 of its 48 units): the numbers are AWS's and are kept. */
const PAST_THE_EDGE = new Set(['aws-res-backup-backup-restore', 'aws-res-backup-recovery-time-objective'])

/** A loader whose every call the test settles by hand. */
function held() {
  const calls: { resolve: (texts: Readonly<Record<string, string>>) => void }[] = []
  const loader = () => new Promise<Readonly<Record<string, string>>>((resolve) => calls.push({ resolve }))
  return { calls, loader }
}

describe("AWS's resource icons, as the table names them", () => {
  it('each of the 417 has its file, its row of the index and its name in the catalogue', () => {
    expect(table.resources).toHaveLength(417)
    expect(readdirSync(at('resources')).sort()).toEqual(table.resources.map((row) => `${row.id}.svg`).sort())
    expect(Object.keys(index.resources.pictures).sort()).toEqual(table.resources.map((row) => row.id).sort())
    expect(index.resources.side).toBe(60)
    for (const row of table.resources) {
      expect(index.resources.pictures[row.id], row.id).toBe(row.colour)
      // No resource icon is a service's picture, and no concept carries one.
      expect(Object.hasOwn(index.pictures, row.id) || Object.hasOwn(index.carries, row.id), row.id).toBe(false)
      const concept = conceptById(row.id)
      expect(concept, row.id).toBeDefined()
      // The file says AWS's own name; the catalogue says “AWS” for the vendor's word.
      const name = words(awsOwnWords(row.id).name ?? concept!.name)
      for (const word of saidByFile(row.file)) expect(name, `${row.id}: "${word}" of AWS's file`).toContain(SPELLED[word] ?? word)
      expect(concept!.label.trim(), row.id).not.toBe('')
    }
  })

  it("each is artwork exactly as the format writes it: 60 by 60 by 20, AWS's sign alone in the one colour of its row", () => {
    for (const row of table.resources) {
      const text = readFileSync(at(`resources/${row.id}.svg`), 'utf8')
      const { artwork, problems } = parseArtwork(text)
      expect(problems, row.id).toEqual([])
      const art = artwork!
      expect(serializeArtwork(art), row.id).toBe(text)
      expect([art.width, art.depth, art.height, art.label, art.bodyFill], row.id).toEqual([60, 60, 20, 'below', row.colour])
      expect(art.elements.map((e) => e.role), row.id).toEqual(art.elements.map((_, i) => (i === 0 ? 'body' : 'detail')))
      for (const path of art.elements) {
        expect(path, row.id).toMatchObject({ tag: 'path', fill: row.colour, stroke: null, opacity: 1, raise: null })
        const d = path.geometry.d
        // Absolute commands and plain numbers of three decimals at the most: nothing else was written. They lie
        // inside the picture, but for two signs that AWS's own file draws a hair past its edge.
        expect(/^M[MLCZHV0-9. -]+$/.test(d), row.id).toBe(true)
        expect(/\.\d{4}/.test(d), row.id).toBe(false)
        const numbers = d.split(/[MLCZHV ]+/).filter(Boolean).map(Number)
        expect(numbers.some((n) => n < 0 || n > 60), row.id).toBe(PAST_THE_EDGE.has(row.id))
        expect(numbers.every((n) => n >= -1 && n <= 61), row.id).toBe(true)
      }
      expect(/<\s*(g|text|defs|use|style|image|linearGradient|radialGradient|clipPath|mask|filter)\b/i.test(text), row.id).toBe(false)
      expect(/\btransform\s*=/.test(text), row.id).toBe(false)
      expect(text.length, row.id).toBeLessThanOrEqual(16_000)
    }
  })
})

describe('a resource icon, in the app', () => {
  const LAMBDA_FUNCTION = 'tiles/aws-res-lambda-lambda-function'
  const BRAKET = 'tiles/aws-braket' // a service's picture, of the rest

  it('comes with a chunk of its own: a service of the rest does not fetch it, and it does not fetch the rest', async () => {
    const rest = held()
    const resources = held()
    setOfficialRestLoader(rest.loader)
    setOfficialResourcesLoader(resources.loader)

    packArtwork(BRAKET)
    expect([rest.calls.length, resources.calls.length]).toEqual([1, 0])
    rest.calls[0].resolve(REST)
    await officialArtReady()
    expect(resources.calls).toHaveLength(0)

    setOfficialRestLoader(rest.loader)
    packArtwork(LAMBDA_FUNCTION)
    packArtwork('slate/aws-res-lambda-lambda-function')
    expect([rest.calls.length, resources.calls.length]).toEqual([1, 1])
  })

  it('is a square of its own size in its colour until its chunk comes, which every export waits for; then the sign, with no body', async () => {
    const { calls, loader } = held()
    setOfficialResourcesLoader(loader)

    const square = packArtwork(LAMBDA_FUNCTION)!
    expect(square.elements).toHaveLength(1)
    expect(square.elements[0]).toMatchObject({ tag: 'rect', geometry: { x: '0', y: '0', width: '60', height: '60' }, fill: '#ed7100', role: 'detail' })
    expect([square.width, square.depth, square.height, square.bodyFill]).toEqual([60, 60, 20, '#ed7100'])

    let ready = false
    const waiting = officialArtReady().then(() => {
      ready = true
    })
    await Promise.resolve()
    expect(ready).toBe(false)
    calls[0].resolve(RESOURCES)
    await waiting

    const sign = packArtwork(LAMBDA_FUNCTION)!
    expect(sign.elements.map((e) => [e.tag, e.fill, e.role])).toEqual([['path', '#ed7100', 'detail']])
    expect([sign.width, sign.depth, sign.height, sign.bodyFill]).toEqual([60, 60, 20, '#ed7100'])
    expect(calls).toHaveLength(1)
  })
})
