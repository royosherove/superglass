import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setOfficialResourcesLoader, setOfficialRestLoader } from '../src/art/official/loader'
import { createDocument, createNode } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { Exporter, ExportError } from './render'

/**
 * A file that the server draws itself waits for the sets of pictures that its own drawing is drawn with, and
 * for no other: a set that does not load refuses the drawings that need it, each with the sentence of a failed
 * export, and every other drawing is made. No server and no browser is started: the exporter is given no built
 * app, and neither format needs one.
 */

const SERVICES = (): Promise<Record<string, string>> => import('../src/art/official/rest').then((module) => module.REST)
const PARTS = (): Promise<Record<string, string>> => import('../src/art/official/resources').then((module) => module.RESOURCES)

/** A set that does not load, and how often it was asked for. */
function away(): { asked: number; loader: () => Promise<Record<string, string>> } {
  const set = {
    asked: 0,
    loader: () => {
      set.asked++
      return Promise.reject(new Error('ENOENT: no such file, open /opt/app/server/chunks/resources.js'))
    },
  }
  return set
}

/** One account zone of a concept: `aws-account` wears a sign of the set of part icons, `cloud-account` wears none. */
function zone(concept: 'aws-account' | 'cloud-account'): ArchDocument {
  const doc = createDocument('Accounts')
  doc.nodes.zone = createNode({ id: 'zone', concept, layerId: doc.layers[0].id, label: 'Account' })
  return doc
}

/** One shape that is drawn with the icon of an AWS service that is not of the first set. */
function service(): ArchDocument {
  const doc = createDocument('Services')
  doc.nodes.braket = { ...createNode({ id: 'braket', layerId: doc.layers[0].id, kind: 'art', label: 'Braket' }), art: 'tiles/aws-braket' }
  return doc
}

const made = async (doc: ArchDocument, format: 'svg' | 'pptx' = 'svg'): Promise<string> =>
  new TextDecoder().decode((await new Exporter({ appUrl: () => null }).export(doc, format, { embedFont: false })).bytes)

const SIGN = '<use xlink:href="#picture-aws-res-organizations-account"'
/** The icon of the service as it is shipped: the square of its colour and, right after it, its sign. A stand-in is the square alone. */
const ICON = 'fill="#ed7100"/><path d="M'
const whole = (svg: string): boolean => svg.startsWith('<svg') && svg.trimEnd().endsWith('</svg>')

let logged: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  expect(logged).not.toHaveBeenCalled()
  logged.mockRestore()
  setOfficialRestLoader(SERVICES)
  setOfficialResourcesLoader(PARTS)
})

describe('the sets of pictures that a file of the server waits for', () => {
  it('makes a drawing with no AWS picture without asking for the icons of the services', async () => {
    const services = away()
    setOfficialRestLoader(services.loader)
    expect(whole(await made(zone('cloud-account')))).toBe(true)
    expect(services.asked).toBe(0)
  })

  it.each(['svg', 'pptx'] as const)('answers a drawing whose set does not load with the sentence of a failed %s export', async (format) => {
    setOfficialResourcesLoader(away().loader)
    const refused: unknown = await made(zone('aws-account'), format).catch((error: unknown) => error)
    expect(refused).toBeInstanceOf(ExportError)
    expect(refused).toMatchObject({ status: 500, message: `The ${format} export failed: The AWS pictures could not be loaded. Try again.` })
  })

  it('makes the next drawing that needs no such set, and the same drawing once its set loads', async () => {
    const parts = away()
    setOfficialResourcesLoader(parts.loader)
    const account = zone('aws-account')
    await expect(made(account)).rejects.toBeInstanceOf(ExportError)

    const asked = parts.asked
    expect(whole(await made(zone('cloud-account')))).toBe(true)
    expect(await made(service())).toContain(ICON)
    expect(parts.asked).toBe(asked)

    setOfficialResourcesLoader(PARTS)
    const svg = await made(account)
    expect(whole(svg)).toBe(true)
    expect(svg).toContain(SIGN)
  }, 120_000)

  it('answers forty drawings asked at once, and refuses only the one whose set does not load', async () => {
    setOfficialResourcesLoader(away().loader)
    const drawings = Array.from({ length: 40 }, (_, at) => (at === 17 ? zone('aws-account') : at % 2 === 0 ? zone('cloud-account') : service()))
    const answers = await Promise.allSettled(drawings.map((doc) => made(doc)))
    const refused = answers.flatMap((answer, at) => (answer.status === 'rejected' ? [at] : []))
    expect(refused).toEqual([17])
    expect((answers[17] as PromiseRejectedResult).reason).toBeInstanceOf(ExportError)
    const drawn = answers.flatMap((answer) => (answer.status === 'fulfilled' ? [answer.value] : []))
    expect(drawn.filter(whole)).toHaveLength(39)
    expect(drawn.filter((svg) => svg.includes(ICON))).toHaveLength(19)
  })
})
