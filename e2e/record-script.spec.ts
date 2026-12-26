import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'
import { filmMeasured, notOfSlideKind } from '../src/export/testing/filmMeasured.ts'
import { openApp } from './helpers.ts'
import { serverIsBehind } from './record-kept.ts'

/*
 * The film of a script, asked of the page as a server's page is asked: a page with no interface, a drawing of
 * two phases laid on it, and the function of the export handle that acts timed view steps and films them. Three
 * poses of the camera and two phases over three seconds are a GIF of 45 pictures and an MP4 of 90, the first
 * picture is not the last, and the same script filmed twice gives the same count and begins with a picture
 * that is the same to the eye. That the two takes are equal entry for entry is held by the rows of
 * src/record/takeScripted.test.ts: the page hands a case no take. Where the browser of the run has no encoder
 * for MP4, the case holds what the film says of that kind.
 *
 * A STEP MAY BEAR A DRAWING IN PLACE OF VIEW STEPS: the state that a batch of operations left. The page lays it
 * as a tab lays a version that it was sent, and the film shows it from that picture on. One case films a
 * boatyard whose last step, a second after the last pose, bears a state with two shapes more: one filled green
 * and one that shows a picture. Neither is in the first picture of the GIF, the green one is in the last, and
 * the camera stands where the last pose put it. The stage, which keeps what the last step laid, draws the
 * pictured shape in the orange of its picture.
 *
 * THE LAST CASE NEEDS THE APP'S OWN SERVER BEHIND THE ADDRESS, with a workspace on this computer; against a page
 * with no server it is skipped. It opens no page of the app: a program saves the drawing in the workspace and
 * asks the export of the server for the film of a script, in the words of that door (seconds and view commands).
 * The server reads the script, opens its own page and answers an MP4 of 90 pictures whose first is not its last;
 * asked again, the same count. The file of the drawing has the same bytes and the same revision after, and no
 * recording of the drawing is kept. A script with a step that the reader refuses is answered 400 with the number
 * of the step, long before a film could be made; a script with no word of a recording beside it is refused too.
 * THE CASE AFTER IT NEEDS THAT SERVER TOO: with `viewport` beside the script the film has the size asked, 1920 by
 * 1080 for a slide, and with none the size of every day. AND SO DOES THE LAST: a script with a length of exactly
 * 60 seconds, the longest that is filmed as a GIF, is answered a GIF of 900 pictures, and one of 61 seconds is
 * refused in the sentence of that bound.
 *
 * A STEP MAY GO INTO THE DIAGRAM INSIDE A SHAPE AND COME OUT OF IT: the page is handed the two view steps as it
 * is handed any other. One case films a mill whose wheel has a loft inside it, with one sack in a magenta that
 * nothing of the yard bears: in at second 1, out at second 2. The sack is in a picture between the two steps and
 * in neither the first nor the last, each change is a cut, and the stage shows the main diagram at the end.
 *
 * RECORD_SCRIPT_LOOK=<a folder> keeps the first and the last picture of the GIF there, with what the case read
 * (of the film with a state under names that begin with `state`; of the film that goes into a diagram, with a
 * picture between its two steps, under names that begin with `inside`);
 * of the film that the server made, the MP4 itself with its first, a middle and its last picture; what the
 * films of the three sizes measured; and of the GIF of 60 seconds the file, its first and its last picture.
 */

const SERVERS_PAGE = 'ui=0&mode=3d&app=basic'

const STYLE = { fill: '#3d6fb4', stroke: 'auto', strokeWidth: 2, textColor: 'auto', fontSize: 15, bold: true, italic: false, opacity: 1 }
const shape = (id: string, label: string, x: number, z: number, more: object = {}) => [id, { id, layerId: 'l_quay', kind: 'box', label, position: { x, z }, lift: 0, size: { width: 140, depth: 90, height: 60 }, rotation: 0, style: STYLE, ...more }]

/** A quay in two phases: a crane and a barge at Ebb, and a buoy that comes with Flood. */
const QUAY = {
  format: 'superglass',
  version: 1,
  id: 'd_quay',
  name: 'The quay at dawn',
  settings: { background: '#10263f', layerSpacing: 240, showLayerPlanes: true, showGrid: true, showShadows: false, gridSize: 20, snapToGrid: true, labelMode: 'flat', shapeTheme: 'tiles', sim: { speed: 1, maxPackets: 400, seed: 1, showCounters: false } },
  layers: [{ id: 'l_quay', name: 'Quay', visible: true, locked: false, color: '#5b8cff' }],
  groundLayerId: 'l_quay',
  views: [],
  phases: [
    { id: 'p_ebb', name: 'Ebb' },
    { id: 'p_flood', name: 'Flood' },
  ],
  nodes: Object.fromEntries([shape('crane', 'Crane', -200, 0), shape('barge', 'Barge', 60, 0), shape('buoy', 'Buoy', 320, 120, { phase: 'p_flood' })]),
  edges: {},
}

const pose = (position: number[], target: number[]) => ({ type: 'view', pose: { position, target, projection: 'perspective', zoom: 1 } })

/** Three seconds: the whole quay at Ebb, then the crane from its side, then the buoy at Flood. */
const TOUR = {
  ticks: 90,
  steps: [
    { tick: 0, actions: [{ type: 'view', phase: 'p_ebb' }, pose([60, 520, 760], [60, 0, 0])] },
    { tick: 30, actions: [pose([-560, 300, 420], [-200, 0, 0])] },
    { tick: 60, actions: [{ type: 'view', phase: 'p_flood' }, pose([640, 360, 520], [320, 0, 120])] },
  ],
}

/** The film of the script as the page makes it: its bytes, how long the page took, or the sentence with which it made none. */
async function filmed(page: Page, kind: 'gif' | 'mp4', script: object = TOUR): Promise<{ bytes: Buffer; seconds: number } | { said: string }> {
  const made = await page.evaluate(
    async ([script, format]) => {
      const film = (window.__app.exportApi as unknown as { filmOfScript: (script: unknown, kind: string) => Promise<Blob> }).filmOfScript
      const began = performance.now()
      try {
        const bytes = new Uint8Array(await (await film(script, format)).arrayBuffer())
        let letters = ''
        for (let from = 0; from < bytes.length; from += 0x8000) letters += String.fromCharCode(...bytes.subarray(from, from + 0x8000))
        return { base64: btoa(letters), seconds: (performance.now() - began) / 1000 }
      } catch (refusal) {
        return { said: String((refusal as Error).message) }
      }
    },
    [script, kind] as const,
  )
  if (made.said !== undefined) return { said: made.said }
  return { bytes: Buffer.from(made.base64, 'base64'), seconds: made.seconds }
}

/** How many pictures a GIF holds, by its blocks. */
function picturesOfGif(bytes: Buffer): number {
  expect(bytes.subarray(0, 6).toString('latin1')).toBe('GIF89a')
  const table = (flags: number): number => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0)
  let at = 13 + table(bytes[10])
  let pictures = 0
  const blocks = (): void => {
    while (bytes[at] !== 0) at += bytes[at] + 1
    at += 1
  }
  while (at < bytes.length && bytes[at] !== 0x3b) {
    if (bytes[at] === 0x21) at += 2
    else if (bytes[at] === 0x2c) {
      pictures += 1
      at += 10 + table(bytes[at + 9]) + 1
    } else throw new Error(`no block of a GIF at ${at}`)
    blocks()
  }
  return pictures
}

/** The picture `index` of a GIF as a PNG: the browser decodes the one and writes the other. */
async function pictureOfGif(page: Page, gif: Buffer, index: number): Promise<Buffer> {
  const png = await page.evaluate(
    async ([text, at]) => {
      /** The decoder of pictures that this browser has, as far as the case asks it. */
      type Decoder = new (from: { data: Uint8Array; type: string }) => { decode: (which: { frameIndex: number }) => Promise<{ image: VideoFrame }> }
      const decoder = new (window as unknown as { ImageDecoder: Decoder }).ImageDecoder({ data: Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0)), type: 'image/gif' })
      const { image } = await decoder.decode({ frameIndex: at })
      const sheet = new OffscreenCanvas(image.displayWidth, image.displayHeight)
      sheet.getContext('2d')!.drawImage(image, 0, 0)
      image.close()
      const bytes = new Uint8Array(await (await sheet.convertToBlob({ type: 'image/png' })).arrayBuffer())
      let letters = ''
      for (let from = 0; from < bytes.length; from += 0x8000) letters += String.fromCharCode(...bytes.subarray(from, from + 0x8000))
      return btoa(letters)
    },
    [gif.toString('base64'), index] as const,
  )
  return Buffer.from(png, 'base64')
}

/** The most levels of 255 that a pixel of two pictures which are the same to the eye is apart in red, green or blue. */
const SAME_TO_THE_EYE = 48

/** Fewer bright pixels than this are no name: at the first pose the name of Crane lays about 220 and that of Barge about 260. */
const NAME_INK = 100

/**
 * Two pictures of one size held against each other: the most levels that one pixel is apart in red, green or
 * blue, and for each picture the bright pixels above the tab of the layer, left of where the two shapes part
 * (the name of Crane) and right of it (the name of Barge). The browser decodes both.
 */
function heldAgainst(page: Page, one: Buffer, other: Buffer): Promise<{ worst: number; names: Array<[crane: number, barge: number]> }> {
  return page.evaluate(
    async (texts) => {
      const [here, there] = await Promise.all(
        texts.map(async (text) => {
          const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))], { type: 'image/png' }))
          const sheet = new OffscreenCanvas(picture.width, picture.height)
          const pen = sheet.getContext('2d')!
          pen.drawImage(picture, 0, 0)
          return pen.getImageData(0, 0, sheet.width, sheet.height)
        }),
      )
      let worst = here.width === there.width && here.height === there.height ? 0 : 255
      for (let at = 0; worst < 255 && at < here.data.length; at += 4) {
        worst = Math.max(worst, Math.abs(here.data[at] - there.data[at]), Math.abs(here.data[at + 1] - there.data[at + 1]), Math.abs(here.data[at + 2] - there.data[at + 2]))
      }
      const names = [here, there].map(({ data, width, height }): [number, number] => {
        const ink: [number, number] = [0, 0]
        for (let y = 0; y < height * 0.8; y += 1) {
          for (let x = 0; x < width; x += 1) {
            const at = (y * width + x) * 4
            if (Math.min(data[at], data[at + 1], data[at + 2]) >= 200) ink[x < width * 0.35 ? 0 : 1] += 1
          }
        }
        return ink
      })
      return { worst, names }
    },
    [one.toString('base64'), other.toString('base64')],
  )
}

async function quayOnAServersPage(page: Page): Promise<void> {
  expect(await openApp(page, SERVERS_PAGE)).toEqual([])
  await page.evaluate((drawing) => window.__app.useDoc.getState().setDocument(drawing as never), QUAY)
  await page.waitForFunction(() => window.__app.bridge.root!.scene.getObjectByName('node:barge') !== undefined && window.__app.exportApi.stageHasArrived())
}

test('A script of three poses and two phases over three seconds is filmed by the page as a GIF of 45 pictures whose first is not its last, and twice with the same count', async ({ page }) => {
  await quayOnAServersPage(page)
  const before = await page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
  const first = await filmed(page, 'gif')
  if ('said' in first) throw new Error(first.said)
  expect(picturesOfGif(first.bytes)).toBe(45)
  const [opens, closes] = [await pictureOfGif(page, first.bytes, 0), await pictureOfGif(page, first.bytes, 44)]
  expect(opens.equals(closes)).toBe(false)
  // The take began after the steps of tick 0: the first picture is the quay at Ebb as the first pose sees it, and the film of the second asking begins with it too.
  const second = await filmed(page, 'gif')
  if ('said' in second) throw new Error(second.said)
  expect(picturesOfGif(second.bytes)).toBe(45)
  // To the eye, not to the byte: a graphics card may draw the edge of a shape a few levels apart from one drawing to the next, and a GIF takes its 256 colours from the pictures that were drawn.
  const opensAgain = await pictureOfGif(page, second.bytes, 0)
  const held = await heldAgainst(page, opens, opensAgain)
  expect(held.worst).toBeLessThanOrEqual(SAME_TO_THE_EYE)
  for (const [crane, barge] of held.names) expect(Math.min(crane, barge)).toBeGreaterThan(NAME_INK)
  // The stage holds the last step, and the drawing is the one that was laid.
  expect(await page.evaluate(() => window.__app.useUI.getState().phaseAt)).toBe('p_flood')
  expect(await page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))).toBe(before)

  const look = process.env.RECORD_SCRIPT_LOOK
  if (!look) return
  writeFileSync(join(look, 'first.png'), opens)
  writeFileSync(join(look, 'first-again.png'), opensAgain)
  writeFileSync(join(look, 'last.png'), closes)
  writeFileSync(join(look, 'gif.json'), JSON.stringify({ firstPictures: held, pictures: [45, 45], seconds: [first.seconds, second.seconds], bytes: [first.bytes.length, second.bytes.length], sameBytes: first.bytes.equals(second.bytes) }))
})

test('The same script is filmed by the page as an MP4 of 90 pictures, and twice with the same count', async ({ page }) => {
  await quayOnAServersPage(page)
  const writes = await page.evaluate(async () => {
    if (typeof VideoEncoder === 'undefined') return false
    const { supported } = await VideoEncoder.isConfigSupported({ codec: 'avc1.42001f', width: 1280, height: 720, bitrate: 4_000_000, framerate: 30 })
    return supported === true
  })
  const first = await filmed(page, 'mp4')
  if (!writes) {
    // This browser has no encoder for MP4: the film says so, and the script was acted for nothing.
    expect(first).toEqual({ said: expect.stringMatching(/MP4/) })
    return
  }
  if ('said' in first) throw new Error(first.said)
  const second = await filmed(page, 'mp4')
  if ('said' in second) throw new Error(second.said)
  const [one, other] = [filmMeasured(first.bytes), filmMeasured(second.bytes)]
  expect([one.said, one.pictures, one.rate]).toEqual([[], 90, { pictures: 30, seconds: 1 }])
  expect([other.said, other.pictures]).toEqual([[], 90])

  const look = process.env.RECORD_SCRIPT_LOOK
  if (look) writeFileSync(join(look, 'mp4.json'), JSON.stringify({ pictures: [one.pictures, other.pictures], seconds: [first.seconds, second.seconds], bytes: [first.bytes.length, second.bytes.length], sameBytes: first.bytes.equals(second.bytes) }))
})

/** The same three seconds in the words of the server's door: seconds from the start, and view commands as a program sends them. */
/** A picture of eight by eight pixels, all of one orange (240, 130, 20): the bytes of a PNG, by their numbers. */
const ORANGE = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 8, 0, 0, 0, 8, 8, 2, 0, 0, 0, 75, 109, 41, 220, 0, 0, 0, 17, 73, 68, 65, 84, 120, 218, 99, 248, 208, 36, 130, 21, 49, 12, 45, 9, 0, 80, 2, 97, 129, 15, 140, 99, 76, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]

/** A boatyard: a slip in the middle. */
const BOATYARD = { ...QUAY, id: 'd_boatyard', name: 'The boatyard', phases: [], nodes: Object.fromEntries([shape('slip', 'Slip', 0, 0)]) }

/**
 * The boatyard as a batch of operations left it: a green mast to the right of the slip, and to its left a chart
 * that shows the orange picture, in hand as a server hands a stored picture to its page.
 */
const YARD_RIGGED = {
  ...BOATYARD,
  nodes: Object.fromEntries([
    shape('slip', 'Slip', 0, 0),
    shape('mast', 'Mast', 340, 0, { style: { ...STYLE, fill: '#2fbf5f' } }),
    shape('chart', 'Chart', -340, 0, { kind: 'image', imageSrc: `data:image/png;base64,${Buffer.from(ORANGE).toString('base64')}` }),
  ]),
}

/** Where the last pose of the yard's script puts the camera. */
const OVER_THE_YARD = { position: [0, 640, 620], target: [0, 0, 0] }

/** Three seconds: the yard from its front, then from above; a second after that pose, and with no pose, the state with the mast and the chart. */
const RIGGING = {
  ticks: 90,
  steps: [
    { tick: 0, actions: [pose([60, 420, 820], [0, 0, 0])] },
    { tick: 30, actions: [pose(OVER_THE_YARD.position, OVER_THE_YARD.target)] },
    { tick: 60, document: YARD_RIGGED },
  ],
}

/** Fewer pixels of a colour than this are no shape of that colour: the mast lays about 55,000 green, the picture of the chart several thousand orange. */
const SHAPE_INK = 600

/** The pixels of a picture that are green and that are orange, each left and right of its middle: the chart stands left, the mast right. */
function inkOfYard(page: Page, picture: Buffer): Promise<{ green: [left: number, right: number]; orange: [left: number, right: number] }> {
  return page.evaluate(async (text) => {
    const drawn = await createImageBitmap(new Blob([Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))], { type: 'image/png' }))
    const sheet = new OffscreenCanvas(drawn.width, drawn.height)
    const pen = sheet.getContext('2d')!
    pen.drawImage(drawn, 0, 0)
    const { data, width } = pen.getImageData(0, 0, sheet.width, sheet.height)
    const green: [number, number] = [0, 0]
    const orange: [number, number] = [0, 0]
    for (let at = 0; at < data.length; at += 4) {
      const [red, mid, blue] = [data[at], data[at + 1], data[at + 2]]
      const side = (at / 4) % width < width / 2 ? 0 : 1
      if (mid > red + 40 && mid > blue + 40) green[side] += 1
      else if (red > mid + 40 && mid > blue + 40) orange[side] += 1
    }
    return { green, orange }
  }, picture.toString('base64'))
}

async function yardOnAServersPage(page: Page): Promise<void> {
  await page.evaluate((drawing) => window.__app.useDoc.getState().setDocument(drawing as never), BOATYARD)
  await page.waitForFunction(() => window.__app.bridge.root!.scene.getObjectByName('node:slip') !== undefined && window.__app.exportApi.stageHasArrived())
}

test('A step that bears a drawing is filmed from its picture on: a shape that the state added and a shape with a picture are in the last picture of the GIF and not in the first, the camera stands at the last pose, and twice the same count', async ({ page }) => {
  expect(await openApp(page, SERVERS_PAGE)).toEqual([])
  type Ink = Awaited<ReturnType<typeof inkOfYard>>
  const films: Array<{ pictures: number; first: Ink; last: Ink; stage: Ink; opens: Buffer; closes: Buffer; keeps: Buffer; seconds: number }> = []
  for (let time = 0; time < 2; time += 1) {
    // The stage keeps what the last step laid: the yard is laid anew before it is filmed again.
    await yardOnAServersPage(page)
    const film = await filmed(page, 'gif', RIGGING)
    if ('said' in film) throw new Error(film.said)
    const [opens, closes] = [await pictureOfGif(page, film.bytes, 0), await pictureOfGif(page, film.bytes, 44)]
    // The stage after the film, as the last step left it: the picture of the chart has come.
    await page.waitForFunction(() => window.__app.exportApi.stageHasArrived())
    const keeps = await page.screenshot()
    films.push({ pictures: picturesOfGif(film.bytes), first: await inkOfYard(page, opens), last: await inkOfYard(page, closes), stage: await inkOfYard(page, keeps), opens, closes, keeps, seconds: film.seconds })
  }
  // The camera stands where the last pose of the script put it: the state was laid a second later and asked none.
  const stands = await page.evaluate(() => window.__app.bridge.camera!.getPose())
  const shapes = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).sort())

  const look = process.env.RECORD_SCRIPT_LOOK
  if (look) {
    writeFileSync(join(look, 'state-first.png'), films[0].opens)
    writeFileSync(join(look, 'state-last.png'), films[0].closes)
    writeFileSync(join(look, 'state-stage.png'), films[0].keeps)
    writeFileSync(join(look, 'state.json'), JSON.stringify({ films: films.map(({ pictures, first, last, stage, seconds }) => ({ pictures, first, last, stage, seconds })), stands, shapes }))
  }

  for (const { pictures, first, last, stage } of films) {
    expect(pictures).toBe(45)
    // Before the state: no green and no orange anywhere.
    expect(Math.max(...first.green, ...first.orange)).toBeLessThan(SHAPE_INK)
    // After it: the mast, green, right of the middle and nowhere left of it.
    expect(last.green[1]).toBeGreaterThan(SHAPE_INK)
    expect(last.green[0]).toBeLessThan(SHAPE_INK)
    // The stage holds the state: the mast right, and left the chart in the orange of its picture.
    expect(stage.green[1]).toBeGreaterThan(SHAPE_INK)
    expect(stage.orange[0]).toBeGreaterThan(SHAPE_INK)
  }
  expect(shapes).toEqual(['chart', 'mast', 'slip'])
  for (const [stood, asked] of [[stands.position, OVER_THE_YARD.position], [stands.target, OVER_THE_YARD.target]]) for (const axis of [0, 1, 2]) expect(Math.abs(stood[axis] - asked[axis])).toBeLessThan(1)
})

/** A magenta that nothing of the mill's yard bears: the fill of the one shape of the loft. */
const SACK_FILL = '#e61fd2'

/** A mill: a wheel with a diagram inside it, the loft, and a barn beside the wheel. In the loft stands one sack. */
const MILL = {
  ...QUAY,
  id: 'd_mill',
  name: 'The mill',
  layers: [{ ...QUAY.layers[0], name: 'Yard' }],
  phases: [],
  nodes: Object.fromEntries([shape('wheel', 'Wheel', -180, 0, { explodesTo: 'd_loft' }), shape('barn', 'Barn', 180, 0)]),
  diagrams: {
    d_loft: {
      id: 'd_loft',
      name: 'The loft',
      layers: [{ id: 'l_loft', name: 'Loft', visible: true, locked: false, color: '#5b8cff' }],
      groundLayerId: 'l_loft',
      views: [],
      nodes: Object.fromEntries([shape('sack', 'Sack', 0, 0, { layerId: 'l_loft', style: { ...STYLE, fill: SACK_FILL } })]),
      edges: {},
    },
  },
}

/** Three seconds: the whole mill, at second 1 into the loft inside the wheel, at second 2 out of it again. */
const INTO_THE_LOFT = {
  ticks: 90,
  steps: [
    { tick: 0, actions: [{ type: 'showAll' }] },
    { tick: 30, actions: [{ type: 'openDiagram', shape: 'wheel' }] },
    { tick: 60, actions: [{ type: 'closeDiagram' }] },
  ],
}

/** The pixels of a picture that are magenta: red and blue both well above green, as the sack is filled and nothing of the yard is. */
function inkOfSack(page: Page, picture: Buffer): Promise<number> {
  return page.evaluate(async (text) => {
    const drawn = await createImageBitmap(new Blob([Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))], { type: 'image/png' }))
    const sheet = new OffscreenCanvas(drawn.width, drawn.height)
    const pen = sheet.getContext('2d')!
    pen.drawImage(drawn, 0, 0)
    const { data } = pen.getImageData(0, 0, sheet.width, sheet.height)
    let magenta = 0
    for (let at = 0; at < data.length; at += 4) if (data[at] > data[at + 1] + 60 && data[at + 2] > data[at + 1] + 60) magenta += 1
    return magenta
  }, picture.toString('base64'))
}

async function millOnAServersPage(page: Page): Promise<void> {
  await page.evaluate((drawing) => window.__app.useDoc.getState().setDocument(drawing as never), MILL)
  await page.waitForFunction(() => window.__app.bridge.root!.scene.getObjectByName('node:barn') !== undefined && window.__app.exportApi.stageHasArrived())
}

/** Which diagram the stage shows (null: the main one) and which shapes are selected there. */
const stageOfMill = (page: Page): Promise<{ open: string | null; selected: string[] }> =>
  page.evaluate(() => ({ open: window.__app.useDoc.getState().doc.openDiagramId ?? null, selected: [...(window.__app.useUI.getState().selection.nodeIds as string[])] }))

test('A script that goes into the diagram inside a shape at second 1 and comes out at second 2 is filmed by the page as a GIF of 45 pictures: the shape of the diagram inside stands in a picture between the two steps and in neither the first nor the last, and twice the same counts', async ({ page }) => {
  expect(await openApp(page, SERVERS_PAGE)).toEqual([])
  const films: Array<{ pictures: number; ink: [first: number, between: number, last: number]; opens: Buffer; inside: Buffer; closes: Buffer; seconds: number; stage: Awaited<ReturnType<typeof stageOfMill>>; stood: unknown; stands: unknown }> = []
  for (let time = 0; time < 2; time += 1) {
    // The stage keeps what the last step left (the main diagram, come out of the wheel): the mill is laid anew before it is filmed again.
    await millOnAServersPage(page)
    const stood = await page.evaluate(() => window.__app.bridge.camera!.getPose())
    const film = await filmed(page, 'gif', INTO_THE_LOFT)
    if ('said' in film) throw new Error(film.said)
    const [opens, inside, closes] = [await pictureOfGif(page, film.bytes, 0), await pictureOfGif(page, film.bytes, 22), await pictureOfGif(page, film.bytes, 44)]
    const ink: [number, number, number] = [await inkOfSack(page, opens), await inkOfSack(page, inside), await inkOfSack(page, closes)]
    films.push({ pictures: picturesOfGif(film.bytes), ink, opens, inside, closes, seconds: film.seconds, stage: await stageOfMill(page), stood, stands: await page.evaluate(() => window.__app.bridge.camera!.getPose()) })
  }

  const look = process.env.RECORD_SCRIPT_LOOK
  if (look) {
    writeFileSync(join(look, 'inside-first.png'), films[0].opens)
    writeFileSync(join(look, 'inside-between.png'), films[0].inside)
    writeFileSync(join(look, 'inside-last.png'), films[0].closes)
    const held = { firstAndLast: (await heldAgainst(page, films[0].opens, films[0].closes)).worst, betweenTwice: (await heldAgainst(page, films[0].inside, films[1].inside)).worst, lastTwice: (await heldAgainst(page, films[0].closes, films[1].closes)).worst }
    writeFileSync(join(look, 'inside.json'), JSON.stringify({ films: films.map(({ pictures, ink, seconds, stage, stood, stands }) => ({ pictures, ink, seconds, stage, stood, stands })), held }))
  }

  for (const { pictures, ink, stage } of films) {
    expect(pictures).toBe(45)
    const [first, between, last] = ink
    // Before the going in and after the coming out: the yard, with nothing magenta. Between them: the sack of the loft.
    expect(first).toBeLessThan(SHAPE_INK)
    expect(between).toBeGreaterThan(SHAPE_INK)
    expect(last).toBeLessThan(SHAPE_INK)
    // The stage holds the last step: the main diagram.
    expect(stage.open).toBeNull()
  }
})

const TOUR_AS_SENT = TOUR.steps.map(({ tick, actions }) => ({ at: tick / 30, actions }))

/** What the export of the server answers a program that asks for a film of a script: the film, or the kind and the sentence of its refusal; with the seconds that it took. */
async function filmAsked(request: APIRequestContext, drawing: string, options: object, kind: 'mp4' | 'gif' = 'mp4'): Promise<{ status: number; said: string; bytes: Buffer; seconds: number }> {
  const began = Date.now()
  const answer = await request.post(`/api/diagrams/${drawing}/export`, { data: { format: kind, options }, timeout: 0 })
  const bytes = await answer.body()
  const seconds = (Date.now() - began) / 1000
  return { status: answer.status(), said: answer.ok() ? '' : String((JSON.parse(bytes.toString('utf8')) as { error?: unknown }).error), bytes, seconds }
}

/** The quay saved in the workspace of the server as a drawing of this run alone, by its id: cases that run beside it save and remove their own. */
async function quaySaved(request: APIRequestContext): Promise<string> {
  const name = `${QUAY.name} ${test.info().testId} ${test.info().workerIndex}-${test.info().repeatEachIndex}-${test.info().retry}`
  const saved = await request.post('/api/diagrams', { data: { ...QUAY, name } })
  expect(saved.status()).toBe(201)
  return ((await saved.json()) as { id: string }).id
}

/** The pictures of an MP4 at these places, from 0, as PNGs: a page plays the film and draws each. */
async function picturesOfMp4(page: Page, film: Buffer, places: number[]): Promise<Buffer[]> {
  const drawn = await page.evaluate(
    async ([text, at]) => {
      const video = document.createElement('video')
      video.muted = true
      const loaded = new Promise<void>((resolve, reject) => {
        video.onloadeddata = () => resolve()
        video.onerror = () => reject(new Error(video.error?.message ?? 'this browser does not play the film'))
      })
      video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))], { type: 'video/mp4' }))
      await loaded
      const sheet = new OffscreenCanvas(video.videoWidth, video.videoHeight)
      const pngs: string[] = []
      for (const place of at) {
        // The middle of the thirtieth of a second in which the picture stands.
        await new Promise<void>((resolve) => {
          video.onseeked = () => resolve()
          video.currentTime = (place + 0.5) / 30
        })
        await new Promise((resolve) => requestAnimationFrame(resolve))
        sheet.getContext('2d')!.drawImage(video, 0, 0)
        const png = await sheet.convertToBlob({ type: 'image/png' })
        const address = await new Promise<string>((resolve) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result))
          reader.readAsDataURL(png)
        })
        pngs.push(address.slice(address.indexOf(',') + 1))
      }
      return pngs
    },
    [film.toString('base64'), places] as const,
  )
  return drawn.map((png) => Buffer.from(png, 'base64'))
}

test('With no page of the app open, the export of the server films a script of three poses and two phases over three seconds as an MP4 of 90 pictures whose first is not its last, and twice with the same count; the saved drawing and its recordings are as before, and a refused step is answered 400 with its number and no film', async ({ page, request }) => {
  test.skip(!(await serverIsBehind(request)), 'the app’s server makes the film in a page of its own, and none answers behind this address')
  // The server makes one film at a time: beside other cases this one waits its turn twice.
  test.slow()
  const { workspace } = (await (await request.get('/api/health')).json()) as { workspace: string }
  const id = await quaySaved(request)
  const script = { what: 'recording', script: TOUR_AS_SENT }
  try {
    /** The file of the drawing in the workspace, with the revision that the server says it has. */
    const drawing = async (): Promise<{ file: Buffer; revision: unknown }> => {
      const file = readdirSync(workspace).find((entry) => entry.startsWith(`${id}.`))!
      return { file: readFileSync(join(workspace, file)), revision: ((await (await request.get(`/api/diagrams/${id}`)).json()) as { revision: unknown }).revision }
    }
    /** The recordings that are kept of the drawing, as the server lists them for a program. */
    const kept = async (): Promise<string> => (await request.post(`/api/diagrams/${id}/export`, { data: { format: 'md', options: { what: 'recording' } } })).text()
    const before = { drawing: await drawing(), kept: await kept() }

    const first = await filmAsked(request, id, script)
    expect([first.status, first.said]).toEqual([200, ''])
    const one = filmMeasured(first.bytes)
    expect([one.said, one.pictures, one.rate]).toEqual([[], 90, { pictures: 30, seconds: 1 }])
    const [opens, middle, closes] = await picturesOfMp4(page, first.bytes, [0, 45, 89])
    expect((await heldAgainst(page, opens, closes)).worst).toBeGreaterThan(SAME_TO_THE_EYE)

    const second = await filmAsked(request, id, script)
    expect([second.status, filmMeasured(second.bytes).pictures]).toEqual([200, 90])

    // Nothing of the drawing changed, and nothing was kept.
    const after = { drawing: await drawing(), kept: await kept() }
    expect(after.drawing.file.equals(before.drawing.file)).toBe(true)
    expect([after.drawing.revision, after.kept]).toEqual([before.drawing.revision, before.kept])

    // A step that the reader refuses: the script is read whole before a page is opened, so the answer comes long before a film could.
    const refused = await filmAsked(request, id, { what: 'recording', script: [...TOUR_AS_SENT, { at: 2.5, actions: [{ type: 'showOnly', shapes: ['no shape of the quay'] }] }] })
    expect([refused.status, refused.said]).toEqual([400, expect.stringMatching(/^steps\[3\]: actions\[0\] \(showOnly\): /)])
    expect(refused.seconds).toBeLessThan(Math.min(first.seconds, second.seconds) / 4)
    // A script that is sent with no word of a recording is not acted, and the answer says where a script goes.
    const beside = await filmAsked(request, id, { script: TOUR_AS_SENT })
    expect([beside.status, beside.said]).toEqual([400, expect.stringMatching(/goes with the export of a recording/)])

    const look = process.env.RECORD_SCRIPT_LOOK
    if (!look) return
    writeFileSync(join(look, 'door.mp4'), first.bytes)
    for (const [picture, png] of Object.entries({ first: opens, middle, last: closes })) writeFileSync(join(look, `door-${picture}.png`), png)
    writeFileSync(join(look, 'door.json'), JSON.stringify({ pictures: [one.pictures, filmMeasured(second.bytes).pictures], seconds: [first.seconds, second.seconds], bytes: [first.bytes.length, second.bytes.length], refused: [refused.said, beside.said], refusedSeconds: [refused.seconds, beside.seconds], revision: after.drawing.revision, kept: after.kept }))
  } finally {
    await request.delete(`/api/diagrams/${id}`)
  }
})

test('With viewport beside the script, the export of the server films the same three seconds as an MP4 of 90 pictures in the size asked: 1920 by 1080 of the kind that a slide program plays, 801 by 601 as 800 by 600, and with no viewport 1600 by 1000', async ({ request }) => {
  test.skip(!(await serverIsBehind(request)), 'the app’s server makes the film in a page of its own, and none answers behind this address')
  // Three films, one at a time, beside whatever else the server films.
  test.slow()
  const id = await quaySaved(request)
  try {
    /** The film of the tour with this viewport beside it, measured: its pictures, its sides as drawn and as shown, and what keeps it from a slide. */
    const sized = async (viewport?: { width: number; height: number }) => {
      const film = await filmAsked(request, id, { what: 'recording', script: TOUR_AS_SENT, ...(viewport && { viewport }) })
      // The browser of this server has no encoder for MP4: the film says so, and nothing is measured.
      if (film.status !== 200) return { said: film.said }
      const measured = filmMeasured(film.bytes)
      return { pictures: measured.pictures, drawn: measured.entrySides, shown: measured.trackSides, notOfSlideKind: notOfSlideKind(measured), seconds: film.seconds, bytes: film.bytes.length }
    }
    const film = (width: number, height: number) => ({ pictures: 90, drawn: { width, height }, shown: { width, height }, notOfSlideKind: [] })

    const slide = await sized({ width: 1920, height: 1080 })
    if ('said' in slide) {
      expect(slide.said).toMatch(/MP4/)
      return
    }
    expect(slide).toMatchObject(film(1920, 1080))
    const odd = await sized({ width: 801, height: 601 })
    expect(odd).toMatchObject(film(800, 600))
    const usual = await sized()
    expect(usual).toMatchObject(film(1600, 1000))

    const look = process.env.RECORD_SCRIPT_LOOK
    if (look) writeFileSync(join(look, 'sizes.json'), JSON.stringify({ slide, odd, usual }))
  } finally {
    await request.delete(`/api/diagrams/${id}`)
  }
})

/** The whole quay at Ebb for 59 seconds, then the buoy at Flood: two steps as a program sends them. */
const MINUTE_AS_SENT = [
  { at: 0, actions: [{ type: 'view', phase: 'p_ebb' }, pose([40, 610, 690], [40, 0, 30])] },
  { at: 59, actions: [{ type: 'view', phase: 'p_flood' }, pose([330, 250, 400], [320, 0, 120])] },
]

/** The bound of time of the case that asks 900 pictures as a GIF, beside whatever else the server films. */
const GIF_OF_A_MINUTE_MS = 300_000

test('With a length of exactly 60 seconds, the export of the server films a script of two steps as a GIF of 900 pictures; with 61 seconds it is refused with 400 in the sentence of the bound', async ({ page, request }) => {
  test.skip(!(await serverIsBehind(request)), 'the app’s server makes the film in a page of its own, and none answers behind this address')
  test.setTimeout(GIF_OF_A_MINUTE_MS)
  const id = await quaySaved(request)
  try {
    // A small page, so that 900 pictures cost little.
    const asked = (duration: number) => filmAsked(request, id, { what: 'recording', script: MINUTE_AS_SENT, duration, viewport: { width: 320, height: 200 } }, 'gif')
    const film = await asked(60)
    expect([film.status, film.said]).toEqual([200, ''])
    expect(picturesOfGif(film.bytes)).toBe(900)
    const longer = await asked(61)
    expect([longer.status, longer.said]).toEqual([400, 'The film of a script is 120 seconds at the most, 60 as a gif.'])

    const look = process.env.RECORD_SCRIPT_LOOK
    if (!look) return
    // The decoder of pictures is had on a page of this computer; the answer of the server's health is one, and no page of the app.
    await page.goto('/api/health')
    writeFileSync(join(look, 'minute.gif'), film.bytes)
    writeFileSync(join(look, 'minute-first.png'), await pictureOfGif(page, film.bytes, 0))
    writeFileSync(join(look, 'minute-last.png'), await pictureOfGif(page, film.bytes, 899))
    writeFileSync(join(look, 'minute.json'), JSON.stringify({ status: film.status, pictures: picturesOfGif(film.bytes), bytes: film.bytes.length, seconds: film.seconds, refused: [longer.status, longer.said], refusedSeconds: longer.seconds }))
  } finally {
    await request.delete(`/api/diagrams/${id}`)
  }
})
