import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { applyOps, createFromOps } from '../src/api/ops'
import { FONT_LIMITS } from '../src/files/fontRead'
import { sha256 } from '../src/files/sha256'
import { madeTtf, oneHeavyLetter } from '../src/files/testing/fontMade'
import { BRAND_LIMITS } from '../src/look/brandRead'
import { CRUMB, file, HEAVY_PICTURE, SPOKE } from '../src/look/testing/brandsMadeUp'
import { startServer } from './app'
import type { RunningServer } from './app'
import { listBrands, putBrand, removeBrand, saveBrand, saveFont, showBrand } from './brandDoor'
import { brandFile, brandsOf, fontOf } from './brands'
import { Workspace, WorkspaceError } from './workspace'

let root: string
let dir: string
let running: RunningServer
let made = 0

beforeAll(async () => {
  root = mkdtempSync(path.join(tmpdir(), 'brand-door-'))
  dir = path.join(root, 'workspace')
  const appDir = path.join(root, 'app')
  mkdirSync(dir)
  mkdirSync(appDir)
  writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir, port: 0, appDir, watch: false })
})
afterAll(async () => {
  await running.close()
  rmSync(root, { recursive: true, force: true })
})
beforeEach(() => rmSync(path.join(dir, 'brands'), { recursive: true, force: true }))

interface Answer {
  status: number
  body: any
}

async function ask(method: string, address: string, body?: unknown): Promise<Answer> {
  const response = await fetch(`${running.url}${address}`, { method, ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
  return { status: response.status, body: JSON.parse(await response.text()) }
}

/** Sends the bytes of a font. */
const put = async (address: string, bytes: Uint8Array): Promise<Answer> => {
  const response = await fetch(`${running.url}/api/brands/${address}`, { method: 'PUT', body: Buffer.from(bytes) })
  return { status: response.status, body: JSON.parse(await response.text()) }
}

/** A folder of its own, with a workspace that no server serves. */
function folder(): Workspace {
  const at = path.join(root, `folder-${++made}`)
  mkdirSync(at)
  return new Workspace(at)
}

/** What a refusal says, with its code. */
async function refusal(run: () => unknown): Promise<string> {
  try {
    await run()
  } catch (error) {
    if (error instanceof WorkspaceError) return `${error.code}: ${error.message}`
    throw error
  }
  return 'nothing was refused'
}

const wearing = (id: string, brand: unknown): object => ({ name: id, id, ops: [{ op: 'addShape', id: 'oven', kind: 'box' }, { op: 'setSettings', brand }] })

describe('/api/brands', () => {
  it('keeps a brand, lists it, shows it as it was sent and removes it', async () => {
    const none = await ask('GET', '/api/brands')
    expect(none).toMatchObject({ status: 200, body: { brands: [], more: false } })
    expect(none.body.text).toContain('This workspace has no brand yet.')
    const kept = await ask('PUT', '/api/brands/crumb', CRUMB)
    expect(kept).toMatchObject({ status: 201, body: { id: 'crumb', name: 'Crumb & Kettle', rules: 3, replaced: false, changed: true, wornAsItWas: [] } })
    expect(kept.body.text).toBe('Kept the brand "crumb": "Crumb & Kettle", 4 colours, 3 rules.\nOn a whole drawing: { "op": "setSettings", "brand": "crumb" }')
    const list = await ask('GET', '/api/brands')
    expect(list.body.brands).toEqual([{ id: 'crumb', name: 'Crumb & Kettle', colours: 4, rules: 3, font: 'Kettle Sans' }])
    expect((await ask('GET', '/api/brands/crumb')).body.brand).toEqual(CRUMB)
    const gone = await ask('DELETE', '/api/brands/crumb')
    expect(gone).toMatchObject({ status: 200, body: { id: 'crumb', deleted: true } })
    expect((await ask('DELETE', '/api/brands/crumb')).status).toBe(404)
  })

  it('replaces one that stands only with ?replace=true, and names the diagrams that wear the earlier one', async () => {
    await ask('PUT', '/api/brands/crumb', CRUMB)
    const worn = await ask('POST', '/api/diagrams', wearing('morning', 'crumb'))
    expect(worn.status).toBe(201)
    const refused = await ask('PUT', '/api/brands/crumb', SPOKE)
    expect(refused).toMatchObject({ status: 409 })
    expect(refused.body.error).toContain('There is a brand "crumb" already')
    expect((await ask('GET', '/api/brands/crumb')).body.brand).toEqual(CRUMB)
    const same = await ask('PUT', '/api/brands/crumb?replace=true', CRUMB)
    expect(same).toMatchObject({ status: 200, body: { changed: false, wornAsItWas: [] } })
    const other = await ask('PUT', '/api/brands/crumb?replace=true', { ...SPOKE, name: 'Crumb' })
    expect(other).toMatchObject({ status: 200, body: { replaced: true, changed: true, wornAsItWas: ['morning'] } })
    expect(other.body.text).toContain('1 diagram wears it as it was: "morning".')
    await ask('DELETE', '/api/diagrams/morning')
  })

  it('refuses a brand with a fault, an id that is none, an address below one and a body that is no brand', async () => {
    const fault = await ask('PUT', '/api/brands/crumb', { ...CRUMB, shapes: [{ where: {}, style: { fill: 'plumm' } }] })
    expect(fault.status).toBe(400)
    expect(fault.body.error).toContain('got "plumm"')
    const near = await ask('PUT', `/api/brands/${encodeURIComponent('Crumb & Kettle')}`, CRUMB)
    expect(near.status).toBe(400)
    expect(near.body.error).toContain('Use "crumb-kettle".')
    expect((await ask('PUT', `/api/brands/${encodeURIComponent('../crumb')}`, CRUMB)).status).toBe(400)
    expect((await ask('GET', '/api/brands/crumb/colours')).status).toBe(404)
    expect((await ask('PUT', '/api/brands/crumb', [])).status).toBe(400)
    expect((await ask('POST', '/api/brands', CRUMB)).status).toBe(405)
    const large = await ask('PUT', '/api/brands/crumb', { ...CRUMB, name: 'x'.repeat(5 * BRAND_LIMITS.bytes) })
    expect(large.status).toBe(413)
    expect((await ask('GET', '/api/brands')).body.brands).toEqual([])
  })
})

describe('a brand out of a diagram', () => {
  const STYLED = [{ op: 'addShape', id: 'oven', kind: 'box', style: { fill: '#4a1d3f' } }, { op: 'addShape', id: 'rack', kind: 'box', style: { fill: '#4a1d3f' } }, { op: 'setSettings', background: '#f7f1e5' }]

  it('is kept with what it took and what it left, on the server and in a folder in the same words', async () => {
    await ask('POST', '/api/diagrams', { name: 'Orders', id: 'orders', ops: STYLED })
    const kept = await ask('PUT', '/api/brands/crumb', { from: 'orders', name: 'Crumb & Kettle' })
    expect(kept).toMatchObject({ status: 201, body: { name: 'Crumb & Kettle', colours: 2, rules: 1, took: ['background #f7f1e5', '"box": fill #4a1d3f'], left: [] } })
    expect(kept.body.text).toBe('Kept the brand "crumb": "Crumb & Kettle", 2 colours, 1 rule.\nTaken from the diagram:\n- background #f7f1e5\n- "box": fill #4a1d3f\nOn a whole drawing: { "op": "setSettings", "brand": "crumb" }')
    const own = folder()
    await own.create({ name: 'Orders', id: 'orders', ops: STYLED })
    expect(await putBrand(own, 'crumb', { from: 'orders', name: 'Crumb & Kettle' }, false)).toEqual(kept.body)
    const before = (await ask('GET', '/api/diagrams/orders')).body.document
    await ask('POST', '/api/diagrams/orders/ops', { ops: [{ op: 'setSettings', brand: 'crumb' }] })
    const { document } = (await ask('GET', '/api/diagrams/orders')).body
    expect([document.nodes, document.edges, document.layers]).toEqual([before.nodes, before.edges, before.layers])
    await ask('DELETE', '/api/diagrams/orders')
  })

  it('takes a logo with it, judged as every picture is, and keeps the one that stands', async () => {
    const LOGO = '<svg viewBox="0 0 40 20"><rect width="40" height="20" fill="#4a1d3f"/></svg>'
    await ask('POST', '/api/diagrams', { name: 'Orders', id: 'orders', ops: STYLED })
    expect((await ask('PUT', '/api/brands/crumb', { from: 'orders', logo: LOGO })).body.took).toContain('the logo that was sent')
    const { pictures } = (await ask('GET', '/api/brands/crumb')).body.brand
    expect(pictures.logo).toContain('#4a1d3f')
    expect((await ask('GET', '/api/brands')).body).toMatchObject({ brands: [{ id: 'crumb', logo: true }], text: expect.stringContaining(', a logo') })
    const again = await ask('PUT', '/api/brands/crumb?replace=true', { from: 'orders', name: 'Crumb & Kettle' })
    expect(again.body.took).toContain('of the brand that stood here its pictures: "logo"')
    expect((await ask('GET', '/api/brands/crumb')).body.brand.pictures).toEqual(pictures)
    expect(await ask('PUT', '/api/brands/plain', { from: 'orders', logo: 7 })).toMatchObject({ status: 400, body: { error: '"logo" must be a text: the logo of the brand as SVG.' } })
    expect((await ask('PUT', '/api/brands/plain', { from: 'orders', logo: '<svg viewBox="0 0 9 9"><script>x</script></svg>' })).body.error).toContain('"pictures.logo" cannot be used:')
    expect((await ask('GET', '/api/brands')).body.brands).toHaveLength(1)
    // An operation takes it from the brand that the drawing wears.
    const laid = await ask('POST', '/api/diagrams/orders/ops', { ops: [{ op: 'setSettings', brand: 'crumb' }] })
    expect(laid.body.results[0].say).toContain('{ "op": "addShape", "artSvg": "brand:logo" }')
    await ask('POST', '/api/diagrams/orders/ops', { ops: [{ op: 'addShape', id: 'mark', artSvg: 'brand:logo' }] })
    expect((await ask('GET', '/api/diagrams/orders')).body.document.nodes.mark).toMatchObject({ kind: 'art', artSvg: pictures.logo })
    await ask('DELETE', '/api/diagrams/orders')
  })

  describe('names the pictures that would be lost with the brand whose place it takes, and writes nothing without the word for it', () => {
    const PLAIN = '<svg viewBox="0 0 9 9"><rect width="9" height="9" fill="#4a1d3f"/></svg>'
    const lie = (written: string): void => {
      mkdirSync(path.join(dir, 'brands'), { recursive: true })
      writeFileSync(path.join(dir, brandFile('crumb')), written)
    }
    const take = (words: string, more: object = {}): Promise<Answer> => ask('PUT', `/api/brands/crumb?replace=true${words}`, { from: 'orders', ...more })
    const TO_GO = 'To keep them, keep this brand under another id. To let them go: --force beside --replace (?force=true over HTTP, "force": true in save_brand).'
    beforeEach(async () => void (await ask('POST', '/api/diagrams', { name: 'Orders', id: 'orders', ops: STYLED })))
    afterEach(async () => void (await ask('DELETE', '/api/diagrams/orders')))

    it('where they are too much together', async () => {
      const written = JSON.stringify({ ...SPOKE, pictures: { logo: PLAIN, p1: HEAVY_PICTURE, small1: PLAIN, small2: PLAIN } })
      lie(written)
      expect(await take('')).toMatchObject({ status: 409, body: { error: `Nothing was written. Pictures of the brand "crumb" that stands here would be lost with it, with no undo: "small1", "small2". Together its pictures ask for more work than a brand may. ${TO_GO}` } })
      expect(readFileSync(path.join(dir, brandFile('crumb')), 'utf8')).toBe(written)
      const { status, body } = await take('&force=true')
      expect([status, body.warnings]).toEqual([200, ['With the brand that stood here these pictures went: "small1", "small2".']])
      expect(Object.keys((await ask('GET', '/api/brands/crumb')).body.brand.pictures)).toEqual(['logo', 'p1'])
      expect((await take('')).body.warnings).toEqual([])
    })

    it('where a new logo leaves no room for them', async () => {
      lie(JSON.stringify({ ...CRUMB, pictures: { logo: PLAIN, small1: PLAIN } }))
      expect((await take('', { logo: HEAVY_PICTURE })).body.error).toContain('with no undo: "small1". Together')
      expect((await take('&force=true', { logo: HEAVY_PICTURE })).body.warnings).toContain('With the brand that stood here these pictures went: "small1".')
    })

    it('where it cannot be read: by the names that its file says, and none where a new logo takes the place of the only one', async () => {
      const faulty = { ...CRUMB, settings: { background: 'oats' } }
      lie(JSON.stringify({ ...faulty, pictures: { logo: PLAIN } }))
      expect((await take('')).body.error).toMatch(/with no undo: "logo"\. The brand cannot be read: .*background/)
      expect((await take('', { logo: PLAIN })).status).toBe(200)
      lie(JSON.stringify({ ...faulty, pictures: {} }))
      expect((await take('')).status).toBe(200)
      lie(JSON.stringify({ ...faulty, logo: PLAIN }))
      expect((await take('')).body.error).toContain('A logo or another picture of the brand "crumb" that stands here may be lost with it, with no undo. The brand cannot be read: ')
      lie('{')
      expect((await take('')).body.error).toContain('A logo or another picture of the brand "crumb" that stands here may be lost with it, with no undo. The brand cannot be read: ')
      expect((await take('&force=true')).body.warnings).toEqual([expect.stringContaining('The brand that stood here could not be read, so a logo or another picture in it may have gone with it: ')])
    })
  })

  it('is refused where the diagram wears the usual look, is not there, or more is sent beside it', async () => {
    await ask('POST', '/api/diagrams', { name: 'Plain', id: 'plain', ops: [{ op: 'addShape', id: 'oven', kind: 'box' }] })
    expect((await ask('PUT', '/api/brands/crumb', { from: 'plain' })).body.error).toBe('There is no brand to take from "Plain". It wears the usual look, so there is nothing to take. Style it until it looks right, then ask again.')
    expect((await ask('PUT', '/api/brands/crumb', { from: 'plane' })).status).toBe(404)
    for (const body of [{ from: 'plain', shapes: [] }, { from: 7 }, { from: 'plain', name: 7 }]) expect((await ask('PUT', '/api/brands/crumb', body)).status).toBe(400)
    expect((await ask('GET', '/api/brands')).body.brands).toEqual([])
    await ask('DELETE', '/api/diagrams/plain')
  })
})

describe('the font of a brand, to draw in', () => {
  const file = madeTtf()
  const hash = sha256(file)
  const font = async (address: string, method = 'GET'): Promise<{ status: number; type: string | null; bytes: Uint8Array }> => {
    const answer = await fetch(`${running.url}/api/fonts/${address}`, { method })
    return { status: answer.status, type: answer.headers.get('content-type'), bytes: new Uint8Array(await answer.arrayBuffer()) }
  }
  beforeEach(() => {
    saveBrand(new Workspace(dir), 'spoke', SPOKE, false)
    writeFileSync(path.join(dir, 'brands', 'other.ttf'), madeTtf({ width: () => 610 }))
  })

  it('is answered by the hash of its file, written anew', async () => {
    await saveFont(new Workspace(dir), 'spoke', 'regular', file, undefined, false)
    const { status, type, bytes } = await font(hash)
    expect([status, type]).toEqual([200, 'font/ttf'])
    expect(sha256(bytes)).not.toBe(hash)
    expect(fontOf(bytes)).toMatchObject({ name: `brand-${hash.slice(0, 16)}`, widths: [[0x20, expect.any(Array)]] })
  })

  it('is not answered once its file is another or gone', async () => {
    const workspace = new Workspace(dir)
    await saveFont(workspace, 'spoke', 'regular', file, undefined, false)
    expect((await font(hash)).status).toBe(200)
    await saveFont(workspace, 'spoke', 'regular', madeTtf({ width: () => 610 }), undefined, true)
    expect((await font(hash)).status).toBe(404)
  })

  it('is found again where another brand names it, and not once none does', async () => {
    const workspace = new Workspace(dir)
    await saveFont(workspace, 'spoke', 'regular', file, undefined, false)
    expect((await font(hash)).status).toBe(200)
    saveBrand(workspace, 'crumb', { ...CRUMB, font: { name: 'Kettle Sans', regular: 'spoke.regular.ttf' } }, false)
    await ask('DELETE', '/api/brands/spoke')
    expect((await font(hash)).status).toBe(200)
    await ask('DELETE', '/api/brands/crumb')
    expect((await font(hash)).status).toBe(404)
  })

  it('answers no file that no brand names, and nothing that is no hash', async () => {
    expect((await font(sha256(madeTtf({ width: () => 610 })))).status).toBe(404)
    for (const address of ['spoke', 'other.ttf', hash.toUpperCase(), `${hash}0`, '..%2Fbrands%2Fother.ttf']) expect((await font(address)).status, address).toBe(400)
    expect((await font(`${hash}/regular`)).status).toBe(404)
    expect((await font(hash, 'PUT')).status).toBe(405)
  })

  it('is answered too by a server that draws files and is told of the folder, which has no brand of its own', async () => {
    await saveFont(new Workspace(dir), 'spoke', 'regular', file, undefined, false)
    const empty = path.join(root, 'draws')
    mkdirSync(empty)
    let folder: string | undefined
    const draws = await startServer({ dir: empty, port: 0, appDir: path.join(root, 'app'), watch: false, agents: false, fontsOf: () => folder })
    try {
      const status = async (): Promise<number> => (await fetch(`${draws.url}/api/fonts/${hash}`)).status
      expect(await status()).toBe(404)
      folder = dir
      expect(await status()).toBe(200)
    } finally {
      await draws.close()
    }
  })
})

describe('the font of a brand', () => {
  it('is not taken where it would be too large to draw in', async () => {
    await ask('PUT', '/api/brands/spoke', SPOKE)
    const answer = await put('spoke/font', oneHeavyLetter())
    expect(answer.status).toBe(400)
    expect(JSON.stringify(answer.body)).toContain('With a letter for each character the font is more than 512 KB.')
    expect((await ask('GET', '/api/brands/spoke')).body.brand.font?.regular).toBeUndefined()
  })

  it('is sent as its bytes, and a drawing that takes the brand keeps the widths of its letters', async () => {
    await ask('PUT', '/api/brands/spoke', SPOKE)
    const given = await put('spoke/font', madeTtf())
    expect(given).toMatchObject({ status: 200, body: { id: 'spoke', font: 'Kettle Sans', cut: 'regular', file: 'brands/spoke.regular.ttf', letters: 95, changed: true, wornAsItWas: [], warnings: [] } })
    expect(given.body.text.split('\n')).toEqual([
      'The brand "spoke" has the font "Kettle Sans", regular: brands/spoke.regular.ttf, 95 letters measured.',
      'You need the right to use this font: its licence says what you may do with it.',
      'The words of the drawing are drawn in the font "Kettle Sans", in the app and in the files that leave it. A 3D model (.glb) keeps the usual font. Slides (export --format pptx) are set in it, and whoever opens them needs the font.',
      'On a whole drawing: { "op": "setSettings", "brand": "spoke" }',
    ])
    await ask('POST', '/api/diagrams', wearing('noon', 'spoke'))
    const { font } = (await ask('GET', '/api/diagrams/noon')).body.document.settings.brand
    expect(font).toMatchObject({ name: 'Kettle Sans', regular: 'spoke.regular.ttf', cuts: { regular: { hash: sha256(madeTtf()) } } })
    expect((await put('spoke/font?cut=bold&name=Spoke%20Sans', madeTtf({ allows: 4 }))).body).toMatchObject({ font: 'Spoke Sans', wornAsItWas: ['noon'], warnings: [expect.stringContaining('fsType 4')] })
    expect((await ask('DELETE', '/api/brands/spoke')).body.text).toContain('Files of its font are left where they are, in the folder "brands": spoke.regular.ttf, spoke.bold.ttf.')
    await ask('DELETE', '/api/diagrams/noon')
  })

  it('is refused with what would pass, on the server and in a folder in the same words', async () => {
    const own = folder()
    await saveBrand(own, 'spoke', SPOKE, false)
    await ask('PUT', '/api/brands/spoke', SPOKE)
    const same = async (cut: 'regular' | 'bold', bytes: Uint8Array, id = 'spoke'): Promise<string> => {
      const { status, body } = await put(`${id}/font?cut=${cut}`, bytes)
      const code = { 400: 'invalid', 404: 'not-found', 409: 'exists' }[status]
      expect(await refusal(() => saveFont(own, id, cut, bytes, undefined, false))).toBe(`${code}: ${body.error}`)
      return body.error
    }
    expect(await same('regular', madeTtf({ allows: 2 }))).toBe('The font was not taken, and the brand is as it was. This font says that it may not be put into files (fsType 2). Use one that may, or ask its maker for such a licence.')
    expect(await same('regular', new Uint8Array())).toContain('The file is empty.')
    expect(await same('bold', madeTtf())).toContain('has no regular font yet')
    expect(await same('regular', madeTtf({ family: ' ' }))).toContain('Say what it is called')
    expect(await same('regular', madeTtf(), 'crumb')).toContain('There is no brand "crumb".')
    await saveFont(own, 'spoke', 'regular', madeTtf(), undefined, false)
    await put('spoke/font', madeTtf())
    expect(await same('regular', madeTtf({ width: () => 610 }))).toContain('has a regular font file already, and it was left as it is. To put this one in its place, with no undo: --replace')
    expect((await put('spoke/font', new Uint8Array(FONT_LIMITS.bytes + 1))).status).toBe(413)
    expect((await put('spoke/font?cut=slanted', madeTtf())).status).toBe(400)
    expect((await ask('GET', '/api/brands/spoke/font')).status).toBe(405)
  })
})

describe('the place of a font file', () => {
  const lying = (id: string, cut: string): string => path.join(dir, 'brands', `${id}.${cut}.ttf`)
  const TURNED = `Kettle${String.fromCodePoint(0x202e)}Sans`

  it.each(['True', 'yes', ''])('is refused, and nothing is written, where a dry run is asked for as %j', async (said) => {
    await ask('PUT', '/api/brands/spoke', SPOKE)
    const answer = await put(`spoke/font?replace=true&dryRun=${said}`, madeTtf())
    expect([answer.status, JSON.stringify(answer.body)]).toEqual([400, expect.stringContaining('in the address must be 1 or 0: ?dryRun=1.')])
    expect((await ask('GET', '/api/brands/spoke')).body.brand.font?.regular).toBeUndefined()
  })

  it('is the one part of a brand that can be tried: a whole brand with "dryRun" is refused and not kept', async () => {
    expect((await ask('PUT', '/api/brands/only-tried?dryRun=1', SPOKE)).status).toBe(400)
    expect((await ask('GET', '/api/brands/only-tried')).status).toBe(404)
  })

  it('is looked at with nothing written where that is asked', async () => {
    await ask('PUT', '/api/brands/spoke', SPOKE)
    const { status, body } = await put('spoke/font?cut=bold&dryRun=true', madeTtf())
    expect([status, body.dryRun, body.changed, body.file]).toEqual([200, true, true, 'brands/spoke.bold.ttf'])
    expect(body.text).toBe('Dry run: nothing was written. The brand "spoke" would have the font "Kettle Sans", bold: brands/spoke.bold.ttf, 95 letters measured.')
    expect(body.warnings).toContain('The brand has no regular font yet: give that one first.')
    expect([existsSync(lying('spoke', 'bold')), (await ask('GET', '/api/brands/spoke')).body.brand]).toEqual([false, SPOKE])
  })

  it('is refused where a file lies there that the brand does not name, and where a folder does', async () => {
    await ask('PUT', '/api/brands/spoke', SPOKE)
    writeFileSync(lying('spoke', 'regular'), madeTtf({ width: () => 610 }))
    expect(await put('spoke/font', madeTtf())).toMatchObject({ status: 409, body: { error: expect.stringMatching(/^The file brands\/spoke\.regular\.ttf lies there already, though the brand "spoke" does not name it, and it was left as it is\. .*: --replace/) } })
    mkdirSync(lying('crumb', 'regular'))
    await ask('PUT', '/api/brands/crumb', { ...CRUMB, font: undefined })
    expect(await put('crumb/font?replace=true', madeTtf())).toMatchObject({ status: 422, body: { error: 'brands/crumb.regular.ttf is a folder: nothing was written. Move it away, then give the font again.' } })
  })

  it('and its name: one that gives way is said, and one with a mark that turns the text behind it is refused', async () => {
    await ask('PUT', '/api/brands/spoke', { ...SPOKE, font: { name: 'House Sans' } })
    expect((await put(`spoke/font?name=${encodeURIComponent(TURNED)}`, madeTtf())).body.error).toContain('The name of the font, "Kettle\\u202eSans", holds a mark that nobody sees and that turns the text behind it: type it without.')
    expect((await ask('PUT', '/api/brands/rye', { ...SPOKE, font: { name: TURNED } })).body.error).toContain('holds a mark that nobody sees')
    expect((await put('spoke/font', madeTtf())).body.warnings).toEqual(['The brand called its font "House Sans". It says "Kettle Sans" now, as the file does. To keep the earlier name, give the font again with --name (?name= over HTTP).'])
    expect((await put('spoke/font', madeTtf())).body.warnings).toEqual([])
    expect((await put('spoke/font?name=House%20Sans', madeTtf())).body.warnings).toEqual([])
  })
})

it('a brand that takes the place of one with a font says that it has none, and where the file of the earlier one lies', async () => {
  await ask('PUT', '/api/brands/spoke', SPOKE)
  await put('spoke/font', madeTtf())
  const { body } = await ask('PUT', '/api/brands/spoke?replace=true', { ...SPOKE, name: 'Spoke' })
  expect(body.warnings).toEqual(['The brand that stood here had the font "Kettle Sans", and this one has none. Its file is still in the folder "brands": spoke.regular.ttf. To give this one a font: superglass brand font spoke <file.ttf> [--bold <file.ttf>]'])
  expect((await ask('PUT', '/api/brands/spoke?replace=true', SPOKE)).body.warnings).toEqual([])
})

describe('a brand by its name', () => {
  it('is laid by an operation, and the drawing keeps which one it is', async () => {
    await ask('PUT', '/api/brands/crumb', CRUMB)
    await ask('POST', '/api/diagrams', { name: 'Evening', id: 'evening', ops: [{ op: 'addShape', id: 'oven', kind: 'box' }] })
    const laid = await ask('POST', '/api/diagrams/evening/ops', { ops: [{ op: 'setSettings', brand: 'crumb' }] })
    expect(laid.status).toBe(200)
    const { document } = (await ask('GET', '/api/diagrams/evening')).body
    expect(document.settings.brand).toMatchObject({ id: 'crumb', name: 'Crumb & Kettle' })
    expect(document.nodes.oven.style.fill).toBe('#4a1d3f')
    await ask('DELETE', '/api/diagrams/evening')
  })

  it('that no brand has is refused with the nearest and those there are, and nothing is made', async () => {
    const none = await ask('POST', '/api/diagrams', wearing('noon', 'crumb'))
    expect(none.status).toBe(400)
    expect(none.body.error).toContain('"brand" "crumb": this workspace has no brand yet. "superglass brand from <diagram> --as <id>" takes one')
    await ask('PUT', '/api/brands/crumb', CRUMB)
    await ask('PUT', '/api/brands/spoke', SPOKE)
    const near = await ask('POST', '/api/diagrams', wearing('noon', 'crumbs'))
    expect(near.body.error).toContain('"brand" "crumbs" is not a brand of this workspace. Did you mean "crumb"? Its brands: "crumb", "spoke".')
    expect((await ask('GET', '/api/diagrams/noon')).status).toBe(404)
  })

  it('whose file has a fault, or names a shape that is not here, says so', () => {
    const { dir: at } = folder()
    mkdirSync(path.join(at, 'brands'))
    writeFileSync(path.join(at, brandFile('torn')), '{')
    writeFileSync(path.join(at, brandFile('ahead')), JSON.stringify(file({ shapes: [{ where: { concept: 'bread-slicer' }, style: { bold: true } }] })))
    const { doc } = createFromOps('Bakery', [{ op: 'addShape', id: 'oven', kind: 'box' }])
    expect(() => applyOps(doc, [{ op: 'setSettings', brand: 'torn' }], { brands: brandsOf(at) })).toThrow('"brand" "torn" cannot be laid')
    const { results } = applyOps(doc, [{ op: 'setSettings', brand: 'ahead' }], { brands: brandsOf(at) })
    expect(JSON.stringify(results[0])).toContain('bread-slicer')
  })
})

describe('a folder without a server', () => {
  it('answers each question with the words of the server', async () => {
    const own = folder()
    expect(await saveBrand(own, 'crumb', CRUMB, false)).toEqual((await ask('PUT', '/api/brands/crumb', CRUMB)).body)
    expect(listBrands(own.dir)).toEqual((await ask('GET', '/api/brands')).body)
    expect(showBrand(own.dir, 'crumb')).toEqual((await ask('GET', '/api/brands/crumb')).body)
    const stands = await ask('PUT', '/api/brands/crumb', SPOKE)
    expect(await refusal(() => saveBrand(own, 'crumb', SPOKE, false))).toBe(`exists: ${stands.body.error}`)
    const unknown = await ask('GET', '/api/brands/crumbs')
    expect(await refusal(() => showBrand(own.dir, 'crumbs'))).toBe(`not-found: ${unknown.body.error}`)
    expect(removeBrand(own.dir, 'crumb')).toEqual((await ask('DELETE', '/api/brands/crumb')).body)
  })

  it('a link under the name of the folder is said, and nothing is read or written there', async () => {
    const own = folder()
    const outside = path.join(root, `outside-${made}`)
    mkdirSync(outside)
    symlinkSync(outside, path.join(own.dir, 'brands'))
    for (const run of [() => listBrands(own.dir), () => showBrand(own.dir, 'crumb'), () => saveBrand(own, 'crumb', CRUMB, true), () => removeBrand(own.dir, 'crumb')]) {
      expect(await refusal(run)).toContain('unreadable: "brands" in this workspace is no folder of its own')
    }
  })

  it('the list says that a brand has a logo and judges none, which can take a second each; whoever asks for the brand is told what is wrong with it', async () => {
    const workspace = folder()
    mkdirSync(path.join(workspace.dir, 'brands'))
    writeFileSync(path.join(workspace.dir, brandFile('crumb')), JSON.stringify({ ...CRUMB, pictures: { logo: 'no picture' } }))
    expect(listBrands(workspace.dir).brands).toEqual([expect.objectContaining({ id: 'crumb', logo: true })])
    expect(await refusal(() => showBrand(workspace.dir, 'crumb'))).toMatch(/^unreadable: .*logo/)
  })

  it('a brand of pictures that are too much together is kept, shown and laid without some, and each answer names them', async () => {
    const workspace = folder()
    const heavy = { ...CRUMB, pictures: { p1: HEAVY_PICTURE, p2: HEAVY_PICTURE, p3: HEAVY_PICTURE, logo: HEAVY_PICTURE } }
    const said = expect.stringMatching(/pictures? of the brand (is|are) left out: .*"p3"\. Together its pictures ask for more work/)
    expect((await saveBrand(workspace, 'kept', heavy, false)).warnings).toEqual(expect.arrayContaining([said]))
    writeFileSync(path.join(workspace.dir, brandFile('crumb')), JSON.stringify(heavy))
    expect(showBrand(workspace.dir, 'crumb').text).toEqual(said)
    const wears = createFromOps('Orders', [{ op: 'setSettings', brand: 'crumb' }], { brands: brandsOf(workspace.dir) })
    expect(wears.results[0].say).toEqual(said)
    expect(() => applyOps(wears.doc, [{ op: 'addShape', artSvg: 'brand:p3' }], { brands: brandsOf(workspace.dir) })).toThrow('"p3" cannot be used. ')
    // What was kept is light: the next reading leaves nothing out.
    expect(showBrand(workspace.dir, 'kept').text).not.toEqual(said)
  })

  it('no brand has the id "none", which takes a brand off a drawing: a file of that name is passed by', async () => {
    const workspace = folder()
    mkdirSync(path.join(workspace.dir, 'brands'))
    writeFileSync(path.join(workspace.dir, 'brands', brandFile('crumb').replace(/^.*crumb/, 'none')), JSON.stringify(CRUMB))
    expect(listBrands(workspace.dir).brands).toEqual([])
    const said = 'invalid: No brand can have the id "none": { "op": "setSettings", "brand": "none" } takes the brand off a drawing. Use another, such as "plain".'
    expect(await refusal(() => saveBrand(workspace, 'none', CRUMB, false))).toBe(said)
    expect(await refusal(() => removeBrand(workspace.dir, 'none'))).toBe(said)
  })

  it('words of a stranger in a file cannot end their line', () => {
    const own = folder()
    mkdirSync(path.join(own.dir, 'brands'))
    const marks = [0x202e, 0x2028, 0x0a]
    writeFileSync(path.join(own.dir, brandFile('crumb')), JSON.stringify(file({ name: `Crumb${marks.map((mark) => String.fromCodePoint(mark)).join('')}Now` })))
    const texts = [listBrands(own.dir).text.split('\n')[0], showBrand(own.dir, 'crumb').text]
    for (const mark of [0x202e, 0x2028]) for (const said of texts) expect(said).not.toContain(String.fromCodePoint(mark))
  })
})

describe('the line under the list of brands', () => {
  it('names a brand that can be laid: none that cannot be read, and not what lies there as "none"', async () => {
    const workspace = folder()
    mkdirSync(path.join(workspace.dir, 'brands'))
    writeFileSync(path.join(workspace.dir, brandFile('none')), JSON.stringify(CRUMB))
    writeFileSync(path.join(workspace.dir, brandFile('a-torn')), '{')
    expect(listBrands(workspace.dir).text).not.toContain('On a whole drawing')
    await putBrand(workspace, 'spoke', SPOKE, false)
    expect(listBrands(workspace.dir).text).toContain('"brand": "spoke"')
  })
})
