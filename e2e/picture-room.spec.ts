import { chromium, expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/*
 * An SVG picture of a drawing is drawn in a hidden frame apart from the page (src/art/room), and the page is handed
 * the finished pixels. Every case counts what the page did: the images that it made, the frames that it laid, the
 * requests that left it.
 *
 * A frame stands apart only where the browser gives it a process of its own. The whole Chromium does; the smaller
 * program in which the other browser tests of this repository run does not. So this file starts the whole Chromium
 * (Playwright's channel "chromium": `npx playwright install chromium` puts it beside the other), and its last case
 * starts the smaller program itself, to hold what the app does in a browser without a room.
 */

test.use({ channel: 'chromium' })

/** The address that holds the text of an SVG picture: its bytes written as base64, as a drawing that is kept holds a picture. */
const addressOf = (text: string): string => `data:image/svg+xml;base64,${Buffer.from(text).toString('base64')}`

/** The text of an honest SVG picture of 24 by 24: blue all over, with a word of its own so that no two are the same. */
const pictureText = (word: string): string => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><title>${word}</title><rect width="24" height="24" fill="#1c7ed6"/></svg>`

/** The address of that picture. */
const picture = (word: string): string => addressOf(pictureText(word))

/**
 * A page for the room's frame that takes its port, says that it hears and holds its thread when it is asked, as the
 * room's own page does. `late` is added to what it says of its hold: with none it proves itself as the room does.
 * It never answers for a picture.
 */
const standInRoom = (late: number): string => `<!doctype html><script>
addEventListener('message', function (event) {
  var port = event.ports[0]
  if (!port) return
  port.onmessage = function (message) {
    var ask = message.data
    if (ask.here) port.postMessage({ n: ask.n, here: true })
    if (!ask.hold) return
    var from = Date.now() + ${late}
    var end = performance.now() + 40
    while (performance.now() < end);
    port.postMessage({ n: ask.n, from: from, to: Date.now() + ${late} })
  }
})
</script>`

/**
 * The text of a recording of noise as ONE filled outline of so many samples, 1,024 by 512: an honest picture
 * that the count takes, and that is slow to draw without a graphics card. The same at every making.
 */
function noiseRecordingText(samples: number): string {
  let seed = 20261206
  const noise = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return (seed / 4294967296) * 2 - 1
  }
  const points = Array.from({ length: samples }, (_, at) => `${((at / (samples - 1)) * 1024).toFixed(2)} ${(256 - noise() * 230).toFixed(1)}`)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 512" width="1024" height="512"><title>A recording of noise</title><path d="M0 256L${points.join('L')}L1024 256Z" fill="#0b7285"/></svg>`
}

/** The address of that recording. */
const noiseRecording = (samples: number): string => addressOf(noiseRecordingText(samples))

/** What the slab of a picture says that the room did not draw in its time, and what the page says once about it. */
const TOO_SLOW_ON_THE_SLAB = 'Picture not drawn: it took too long to draw'
const TOO_SLOW_SAID = 'A picture of the drawing is not drawn: it took too long to draw. Replace it with a PNG of it.'
/** What the page says once after a file that left such a picture out. */
const TOO_SLOW_FOR_THE_FILE = 'A picture of the drawing is left out of this file: it took too long to draw. Replace it with a PNG of it.'
/** What the export window's preview says of two pictures that the sum of its written pictures left out: nothing of the file. */
const TWO_PAST_THE_SUM_IN_THE_PREVIEW = "2 pictures of the drawing are left out of this preview: the drawing's pictures are too large together to show here."
/** What the preview of a PDF says of one photo that a PDF cannot hold as it is stored. */
const NOT_IN_THE_PDF = 'A picture of the drawing will not be in the PDF: a PDF cannot hold it as it is stored. Replace it with a PNG or a JPEG of it.'
/** A photo of one pixel with letters behind its base64: a browser draws it, and a PDF's converter does not load it. */
const PHOTO_A_PDF_DOES_NOT_TAKE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==#x'

/** What the door says of a picture file that the room did not draw in its time. */
const tooSlowAtTheDoor = (name: string): string => `“${name}” was not read: it took too long to draw. Save a simpler copy of it from a drawing tool, or save it as a PNG.`

/** Longer than a room's clock and a picture's run on a free page, in milliseconds (`ASK_MS` of src/art/room/client.ts is 2,000). */
const AT_WORK_MS = 2300
/** The longest that a picture stays in its room by the wall on a page at work, in milliseconds (`WALL_MS` of src/art/room/client.ts). */
const WALL_MS = 10_000
/** The steps of a room's clock, each a turn of the page (`STEPS` of src/art/room/client.ts). */
const STEPS = 20

/** A room that proves itself and never answers for a picture. */
const SILENT_ROOM = standInRoom(0)
/** A room that fails its proof: it says that its hold began a second after the page's had ended. */
const LATE_ROOM = standInRoom(1000)

/** A moment of the page: its own clock in milliseconds, and how many of the tasks that a case made it work in had ended. */
interface Moment {
  at: number
  tasks: number
}

/** What a page counted of itself. */
interface Counted {
  /** Every address that the page made an image of. */
  images: string[]
  /** The frames that the page laid, each as it stood when it was laid; and the most that stood at one time. */
  frames: Array<{ sandbox: string | null; hidden: boolean; address: string | null }>
  most: number
  /** The text that a frame of the page's own text is handed in the place of its text; null where it is handed its own. */
  standIn: string | null
  /** True where the stand-in is handed to the next frame alone. */
  once: boolean
  /** For how long the page's own thread is held right after a frame is laid, and right after a picture is handed to a room, in milliseconds. */
  held: { afterFrame: number; afterPicture: number }
  /** How many of the tasks that a case made the page work in have ended. */
  tasks: number
  /** When a picture was last handed to a room, and when a frame was last taken out; null before the first. */
  handed: Moment | null
  takenOut: Moment | null
}

const countedBy = (): Counted => (window as unknown as { counted: Counted }).counted

/**
 * Has the page count itself from its first script on: the images it makes and the frames it lays. With `standIn`,
 * that text stands in for the text of every frame that is laid until `standingIn` says otherwise.
 */
async function counting(page: Page, standIn: string | null = null): Promise<void> {
  await page.addInitScript(
    ({ atFirst }) => {
      // The page alone counts: a frame inside it runs this script too.
      if (window.top !== window) return
      const counted: Counted = { images: [], frames: [], most: 0, standIn: atFirst, once: false, held: { afterFrame: 0, afterPicture: 0 }, tasks: 0, handed: null, takenOut: null }
      const moment = (): Moment => ({ at: performance.now(), tasks: counted.tasks })
      Object.assign(window, { counted })
      const holdsThread = (ms: number): void => {
        let now = performance.now()
        const until = now + ms
        while (now < until) now = performance.now()
      }
      const post = MessagePort.prototype.postMessage as (this: MessagePort, ...handed: unknown[]) => void
      MessagePort.prototype.postMessage = function (this: MessagePort, ...handed: unknown[]) {
        post.apply(this, handed)
        const [word] = handed
        if (typeof word !== 'object' || word === null || !('picture' in word)) return
        counted.handed = moment()
        holdsThread(counted.held.afterPicture)
      }
      const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!
      Object.defineProperty(HTMLImageElement.prototype, 'src', {
        ...src,
        set(address: string) {
          counted.images.push(address)
          src.set!.call(this, address)
        },
      })
      const srcdoc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'srcdoc')!
      Object.defineProperty(HTMLIFrameElement.prototype, 'srcdoc', {
        ...srcdoc,
        set(text: string) {
          srcdoc.set!.call(this, counted.standIn ?? text)
          if (counted.once) counted.standIn = null
        },
      })
      new MutationObserver((changes) => {
        for (const change of changes) {
          for (const node of change.addedNodes) {
            if (!(node instanceof HTMLIFrameElement)) continue
            const box = node.getBoundingClientRect()
            counted.frames.push({ sandbox: node.getAttribute('sandbox'), hidden: box.width === 0 && box.height === 0 && getComputedStyle(node).visibility === 'hidden', address: node.getAttribute('src') })
            holdsThread(counted.held.afterFrame)
          }
          for (const node of change.removedNodes) if (node instanceof HTMLIFrameElement) counted.takenOut = moment()
        }
        counted.most = Math.max(counted.most, document.querySelectorAll('iframe').length)
      }).observe(document, { childList: true, subtree: true })
    },
    { atFirst: standIn },
  )
}

/** From now on the frames that the page lays are handed this text in the place of their own: every frame, or the next alone. Null: their own. */
const standingIn = (page: Page, standIn: string | null, once = false): Promise<void> =>
  page.evaluate(
    (now) => {
      Object.assign((window as unknown as { counted: Counted }).counted, now)
    },
    { standIn, once },
  )

/** From now on the page's own thread is held for so long right after each frame is laid, or right after each picture is handed to a room. */
const heldAfter = (page: Page, held: Partial<Counted['held']>): Promise<void> =>
  page.evaluate((now) => {
    Object.assign((window as unknown as { counted: Counted }).counted.held, now)
  }, held)

/** The page works in tasks of so long, one after the other, for so long in all: between two of them it comes to what waits for it. */
const worksInTasks = (page: Page, task: number, inAll: number): Promise<void> =>
  page.evaluate(
    ({ each, all }) => {
      const ends = performance.now() + all
      const work = (): void => {
        let now = performance.now()
        const until = now + each
        while (now < until) now = performance.now()
        ;(window as unknown as { counted: Counted }).counted.tasks += 1
        if (now < ends) setTimeout(work)
      }
      setTimeout(work)
    },
    { each: task, all: inAll },
  )

const counted = (page: Page): Promise<Counted> => page.evaluate(countedBy)
const framesNow = (page: Page): Promise<number> => page.evaluate(() => document.querySelectorAll('iframe').length)

/** What the page said in red while a case ran: its errors, and the errors of its console. */
function saidInRed(page: Page): string[] {
  const said: string[] = []
  page.on('pageerror', (error) => said.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') said.push(message.text())
  })
  return said
}

/** Every request that a frame inside the page sent: the room is made of the page's own text and sends none. */
function askedByFrames(page: Page): string[] {
  const asked: string[] = []
  page.on('request', (request) => {
    if (request.frame() !== page.mainFrame()) asked.push(request.url())
  })
  return asked
}

/** Lays image shapes of so many units a side that hold the addresses, side by side on the open drawing; answers their ids. */
const layIn = (page: Page, side: number, ...addresses: string[]): Promise<string[]> =>
  page.evaluate(
    ({ pictures, units }) => {
      const state = window.__arch3d.useDoc.getState() as { doc: { layers: Array<{ id: string }> }; addNode: (input: object) => string }
      return pictures.map((imageSrc, at) => state.addNode({ kind: 'image', layerId: state.doc.layers[0].id, x: at * (units + 30), z: 220, size: { width: units, depth: units }, imageSrc, label: `Mark ${at + 1}` }))
    },
    { pictures: addresses, units: side },
  )

/** Lays image shapes of the usual size that hold the addresses; answers their ids. */
const lay = (page: Page, ...addresses: string[]): Promise<string[]> => layIn(page, 120, ...addresses)

/**
 * What the graphics card is handed for the picture of an image shape: its size, and the red, green and blue of its
 * middle. Null while the shape shows no picture.
 */
const onTheCard = (page: Page, id: string): Promise<{ width: number; height: number; middle: number[] } | null> =>
  page.evaluate((nodeId) => {
    let handed: { width: number; height: number; middle: number[] } | null = null
    window.__arch3d.bridge.root!.scene.getObjectByName(`node:${nodeId}`)?.traverse((part: object) => {
      const material = (part as { material?: { isMeshStandardMaterial?: boolean; map?: { image?: HTMLCanvasElement } | null } }).material
      const drawn = material?.isMeshStandardMaterial ? material.map?.image : undefined
      if (!(drawn instanceof HTMLCanvasElement)) return
      const middle = drawn.getContext('2d')!.getImageData(drawn.width >> 1, drawn.height >> 1, 1, 1).data
      handed = { width: drawn.width, height: drawn.height, middle: [middle[0], middle[1], middle[2]] }
    })
    return handed
  }, id)

/** The picture as the card holds it once it was drawn: 24 by 24, in its blue. */
const THE_PICTURE = { width: 24, height: 24, middle: [0x1c, 0x7e, 0xd6] }

/** The words that stand on a shape's slab in the place of a picture. */
const wordsOnSlab = (page: Page, id: string): Promise<string[]> =>
  page.evaluate((nodeId) => {
    const words: string[] = []
    window.__arch3d.bridge.root!.scene.getObjectByName(`node:${nodeId}`)?.traverse((part: object) => {
      const text = (part as { text?: unknown }).text
      if (typeof text === 'string') words.push(text)
    })
    return words
  }, id)

/** Every sentence that the page says to the person just now. */
const saidByThePage = (page: Page): Promise<string[]> => page.evaluate(() => (window.__arch3d.useUI.getState() as { toasts: Array<{ message: string }> }).toasts.map((toast) => toast.message))

/** The drawing as the app writes it to a file. */
const written = (page: Page): Promise<string> => page.evaluate(async () => (await window.__arch3d.exportApi.exportDiagram('json', {})).blob.text())

test('an SVG picture is drawn in one hidden frame: the page makes no image of it, asks nothing for the frame and takes it out when nothing waits', async ({ page }) => {
  const said = saidInRed(page)
  const asked = askedByFrames(page)
  await counting(page)
  await openApp(page)
  const address = picture('one')

  const [shape] = await lay(page, address)
  await expect.poll(() => onTheCard(page, shape)).toEqual(THE_PICTURE)
  await expect.poll(() => framesNow(page)).toBe(0)

  const { images, frames, most } = await counted(page)
  expect(images.filter((made) => made === address)).toEqual([])
  expect(frames).toEqual([{ sandbox: 'allow-scripts', hidden: true, address: null }])
  expect(most).toBe(1)
  expect(asked).toEqual([])
  expect(await written(page)).toContain(JSON.stringify(address))
  expect(said).toEqual([])
})

test('a row of pictures is drawn by one frame, one after the other', async ({ page }) => {
  const said = saidInRed(page)
  await counting(page)
  await openApp(page)
  const addresses = [picture('one'), picture('two'), picture('three')]

  const shapes = await lay(page, ...addresses)
  for (const shape of shapes) await expect.poll(() => onTheCard(page, shape)).toEqual(THE_PICTURE)
  await expect.poll(() => framesNow(page)).toBe(0)

  const { images, frames, most } = await counted(page)
  expect(images.filter((made) => addresses.includes(made))).toEqual([])
  expect(frames).toHaveLength(1)
  expect(most).toBe(1)
  expect(said).toEqual([])
})

test('a room that does not answer for a picture is taken out: the slab says why, the page says once what to do, the picture stays in the drawing, and a new room answers for the next', async ({ page }) => {
  const said = saidInRed(page)
  await counting(page, SILENT_ROOM)
  await openApp(page)
  const unanswered = picture('one')
  const next = picture('two')

  const [slab] = await lay(page, unanswered)
  await expect.poll(() => wordsOnSlab(page, slab)).toContain(TOO_SLOW_ON_THE_SLAB)
  expect(await saidByThePage(page)).toContain(TOO_SLOW_SAID)
  expect(await framesNow(page)).toBe(0)
  expect(await onTheCard(page, slab)).toBeNull()

  await standingIn(page, null)
  const [shape] = await lay(page, next)
  await expect.poll(() => onTheCard(page, shape)).toEqual(THE_PICTURE)
  await expect.poll(() => framesNow(page)).toBe(0)

  const { images, frames, most } = await counted(page)
  expect(images.filter((made) => made === unanswered || made === next)).toEqual([])
  expect(frames).toHaveLength(2)
  expect(most).toBe(1)
  expect(await wordsOnSlab(page, slab)).toContain(TOO_SLOW_ON_THE_SLAB)
  expect(await written(page)).toContain(JSON.stringify(unanswered))
  expect(said).toEqual([])
})

test('a recording of noise that the room does not draw in its time is taken out with it: its slab says why, the page says once what to do, and the page makes no image of it', async ({ page }) => {
  const said = saidInRed(page)
  await counting(page)
  await openApp(page)
  const recording = noiseRecording(81_000)

  const [slab] = await lay(page, recording)
  await expect.poll(() => wordsOnSlab(page, slab), { timeout: 15_000 }).toContain(TOO_SLOW_ON_THE_SLAB)
  expect(await saidByThePage(page)).toContain(TOO_SLOW_SAID)
  expect(await framesNow(page)).toBe(0)

  const { images, frames } = await counted(page)
  expect(images.filter((made) => made === recording)).toEqual([])
  expect(frames).toHaveLength(1)
  expect(said).toEqual([])
})

test('a page whose own thread is held for longer than a room’s clock right after each frame is laid still hears its room: one frame proves itself and draws the picture, and the page makes no image of it', async ({ page }) => {
  const said = saidInRed(page)
  await counting(page)
  await openApp(page)
  await heldAfter(page, { afterFrame: AT_WORK_MS })
  const address = picture('one')

  const [shape] = await lay(page, address)
  await expect.poll(() => onTheCard(page, shape), { timeout: 15_000 }).toEqual(THE_PICTURE)
  await expect.poll(() => framesNow(page)).toBe(0)

  const { images, frames, most } = await counted(page)
  expect(images.filter((made) => made === address)).toEqual([])
  expect(frames).toEqual([{ sandbox: 'allow-scripts', hidden: true, address: null }])
  expect(most).toBe(1)
  expect(said).toEqual([])
})

test('a picture is drawn where the page’s own thread is held for longer than the picture’s clock right after it is handed to its room: nothing says that it took too long', async ({ page }) => {
  const said = saidInRed(page)
  await counting(page)
  await openApp(page)
  await heldAfter(page, { afterPicture: AT_WORK_MS })
  const address = picture('one')

  const [shape] = await lay(page, address)
  await expect.poll(() => onTheCard(page, shape), { timeout: 15_000 }).toEqual(THE_PICTURE)
  await expect.poll(() => framesNow(page)).toBe(0)

  expect(await wordsOnSlab(page, shape)).not.toContain(TOO_SLOW_ON_THE_SLAB)
  expect(await saidByThePage(page)).not.toContain(TOO_SLOW_SAID)
  const { images, frames } = await counted(page)
  expect(images.filter((made) => made === address)).toEqual([])
  expect(frames).toHaveLength(1)
  expect(said).toEqual([])
})

test('on a page that works in long tasks a room that does not answer for a picture is taken out at the first turn of the page after the wall bound, long before twenty such tasks: its slab says why', async ({ page }) => {
  test.setTimeout(90_000)
  const said = saidInRed(page)
  await counting(page, SILENT_ROOM)
  await openApp(page)
  // Twenty tasks of this length are thirty seconds: the clock's steps alone would keep the room so long.
  await worksInTasks(page, 1500, 45_000)
  const unanswered = picture('one')

  const [slab] = await lay(page, unanswered)
  await expect.poll(() => wordsOnSlab(page, slab), { timeout: 60_000 }).toContain(TOO_SLOW_ON_THE_SLAB)
  expect(await framesNow(page)).toBe(0)

  // Judged by the page's own clock and its own count of tasks: a machine at work makes both later, never sooner.
  const { handed, takenOut, images } = await counted(page)
  expect(takenOut!.at - handed!.at).toBeGreaterThanOrEqual(WALL_MS)
  expect(takenOut!.tasks - handed!.tasks).toBeLessThan(STEPS)
  expect(images.filter((made) => made === unanswered)).toEqual([])
  expect(said).toEqual([])
})

test('a picture whose room fails its proof is asked of the next room by itself: it is drawn there, and the page makes no image of it', async ({ page }) => {
  const said = saidInRed(page)
  await counting(page)
  await openApp(page)
  const first = picture('one')
  const later = picture('two')

  const [before] = await lay(page, first)
  await expect.poll(() => onTheCard(page, before)).toEqual(THE_PICTURE)
  await expect.poll(() => framesNow(page)).toBe(0)

  await standingIn(page, LATE_ROOM, true)
  const [shape] = await lay(page, later)
  await expect.poll(() => onTheCard(page, shape)).toEqual(THE_PICTURE)
  await expect.poll(() => framesNow(page)).toBe(0)

  const { images, frames, most } = await counted(page)
  expect(images.filter((made) => made === first || made === later)).toEqual([])
  expect(frames).toHaveLength(3)
  expect(most).toBe(1)
  expect(said).toEqual([])
})

/** Hands the text of an SVG picture to "Insert an image" as a file of that name, as a person who chose it in the file window. */
async function chosenAtTheDoor(page: Page, name: string, text: string): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => void window.__arch3d.runCommand('insert.image'))])
  await chooser.setFiles({ name, mimeType: 'image/svg+xml', buffer: Buffer.from(text) })
}

/** The image shapes of the open drawing: the name of each, the kind of picture that it holds and its size. */
const imageShapes = (page: Page): Promise<Array<{ label: string; holds: string; width: number; depth: number }>> =>
  page.evaluate(() => {
    const { doc } = window.__arch3d.useDoc.getState() as { doc: { nodes: Record<string, { kind: string; label: string; imageSrc?: string; size: { width: number; depth: number } }> } }
    return Object.values(doc.nodes)
      .filter((node) => node.kind === 'image')
      .map((node) => ({ label: node.label, holds: (node.imageSrc ?? '').split(';')[0], width: node.size.width, depth: node.size.depth }))
  })

/** From now on the page counts the longest that its own thread stayed away from its turns, in milliseconds. */
const countingGaps = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const gaps = { longest: 0 }
    Object.assign(window, { gaps })
    let last = performance.now()
    const turn = (): void => {
      const now = performance.now()
      gaps.longest = Math.max(gaps.longest, now - last)
      last = now
      setTimeout(turn)
    }
    setTimeout(turn)
  })
const longestGap = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { gaps: { longest: number } }).gaps.longest)

/**
 * The longest that a page may stay away from its turns where a case must hold a time at all, in milliseconds: far
 * more than a busy machine takes for what the page does by rule, and far less than a page that draws a recording
 * of noise itself (tens of seconds). What the rule is, a case holds by a count.
 */
const AWAY_AT_THE_MOST = 5000

/** A writing of one of the page's canvases: its size, and whether the page had a turn of its own since the writing before it. */
interface Writing {
  width: number
  height: number
  alone: boolean
}

/**
 * From now on the page counts each writing of a canvas: a task that the page posts to itself when a writing begins
 * has run before the next begins where the page took a turn between the two, whatever the machine's load.
 */
const countingWritings = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const writings: Writing[] = []
    Object.assign(window, { writings })
    let noTurnSince = false
    const write = HTMLCanvasElement.prototype.toDataURL
    HTMLCanvasElement.prototype.toDataURL = function (this: HTMLCanvasElement, ...asked: Parameters<typeof write>): string {
      writings.push({ width: this.width, height: this.height, alone: !noTurnSince })
      noTurnSince = true
      const { port1, port2 } = new MessageChannel()
      port1.onmessage = () => {
        port1.close()
        noTurnSince = false
      }
      port2.postMessage(null)
      return write.apply(this, asked)
    }
  })
const writingsOf = (page: Page): Promise<Writing[]> => page.evaluate(() => (window as unknown as { writings: Writing[] }).writings)

/** The images that the page made of a picture file since so many were made: of an address of the page's own for a file, or of the address of the file's text. */
const madeOfTheFile = async (page: Page, since: number, text: string): Promise<string[]> => (await counted(page)).images.slice(since).filter((made) => made.startsWith('blob:') || made === addressOf(text))

test('an honest SVG file that is inserted is drawn in the hidden frame and added as before: its shape has the picture’s proportions and holds the drawing, and the page makes no image of the file', async ({ page }) => {
  const said = saidInRed(page)
  await counting(page)
  await openApp(page)
  const before = await imageShapes(page)
  const made = (await counted(page)).images.length

  await chosenAtTheDoor(page, 'mark.svg', pictureText('one'))
  // A picture of 24 by 24 stands on a shape of 48 by 48, the smallest that a picture is given, as the page's own drawing of it.
  await expect.poll(() => imageShapes(page)).toEqual([...before, { label: 'Mark', holds: 'data:image/jpeg', width: 48, depth: 48 }])
  await expect.poll(() => framesNow(page)).toBe(0)

  expect(await madeOfTheFile(page, made, pictureText('one'))).toEqual([])
  expect((await counted(page)).frames).toEqual([{ sandbox: 'allow-scripts', hidden: true, address: null }])
  expect(await saidByThePage(page)).toEqual([])
  expect(said).toEqual([])
})

test('a recording of noise that is inserted as a file and that the room does not draw in its time is not added: the page says why and how the picture still comes in, makes no image of the file, and stays on its turns', async ({ page }) => {
  const said = saidInRed(page)
  await counting(page)
  await openApp(page)
  const before = await imageShapes(page)
  const made = (await counted(page)).images.length
  const recording = noiseRecordingText(81_000)
  await countingGaps(page)

  await chosenAtTheDoor(page, 'noise.svg', recording)
  await expect.poll(() => saidByThePage(page), { timeout: 15_000 }).toEqual([tooSlowAtTheDoor('noise.svg')])
  await expect.poll(() => framesNow(page)).toBe(0)

  expect(await longestGap(page)).toBeLessThan(AWAY_AT_THE_MOST)
  expect(await imageShapes(page)).toEqual(before)
  expect(await madeOfTheFile(page, made, recording)).toEqual([])
  expect((await counted(page)).frames).toEqual([{ sandbox: 'allow-scripts', hidden: true, address: null }])

  // Chosen a second time, under another name, it is refused at once: no frame is laid for a picture that a room gave up.
  await chosenAtTheDoor(page, 'again.svg', recording)
  await expect.poll(() => saidByThePage(page)).toEqual([tooSlowAtTheDoor('noise.svg'), tooSlowAtTheDoor('again.svg')])
  expect((await counted(page)).frames).toHaveLength(1)
  expect(await madeOfTheFile(page, made, recording)).toEqual([])
  expect(said).toEqual([])
})

/** The key under which the app keeps the open drawing by itself, and opens it again (`AUTOSAVE_KEY` of src/persistence/storage.ts). */
const KEPT_UNDER = 'superglass.autosave.v1'

/** The examples that a kept drawing is made of, each with the pictures that are laid on it before it is kept. */
const KEPT_DRAWINGS = [
  { what: 'a kept drawing with an SVG picture', query: 'sample=tiny&mode=2d', words: ['one'] },
  { what: 'a kept drawing with two SVG pictures', query: 'sample=tiny&mode=2d', words: ['one', 'two'] },
  { what: 'the largest example, kept with an SVG picture', query: 'sample=factory-pack&mode=2d', words: ['one'] },
]

for (const { what, query, words } of KEPT_DRAWINGS) {
  test(`${what} is opened by a fresh page: its pictures are drawn in one hidden frame while the page starts, and the page makes no image of them`, async ({ page, browser, baseURL, viewport }) => {
    const addresses = words.map(picture)
    await openApp(page, query)
    const shapes = await lay(page, ...addresses)
    const kept = await written(page)

    // A browser that was never here: its storage holds the drawing where the app keeps one by itself, and nothing of the page that made it.
    const context = await browser.newContext({ baseURL, viewport })
    try {
      const fresh = await context.newPage()
      const said = saidInRed(fresh)
      await counting(fresh)
      await fresh.addInitScript(
        ({ key, drawing }) => {
          if (window.top === window) window.localStorage.setItem(key, drawing)
        },
        { key: KEPT_UNDER, drawing: kept },
      )
      await openApp(fresh, 'mode=2d')
      for (const shape of shapes) await expect.poll(() => onTheCard(fresh, shape)).toEqual(THE_PICTURE)
      await expect.poll(() => framesNow(fresh)).toBe(0)

      const { images, frames, most } = await counted(fresh)
      expect(images.filter((made) => addresses.includes(made))).toEqual([])
      expect(frames).toEqual([{ sandbox: 'allow-scripts', hidden: true, address: null }])
      expect(most).toBe(1)
      expect(said).toEqual([])
    } finally {
      await context.close()
    }
  })
}

test("under the policy that the app's own server sends with its page, a picture is drawn in the frame and nothing is refused", async ({ page }) => {
  const said = saidInRed(page)
  await counting(page)
  await page.addInitScript(() => {
    if (window.top !== window) return
    const refused: string[] = []
    document.addEventListener('securitypolicyviolation', (event) => refused.push(`${event.effectiveDirective} ${event.blockedURI}`))
    Object.assign(window, { refusedByPolicy: refused })
  })
  const answer = await page.goto('/?sample=tiny&mode=2d')
  // A development or preview server sends no policy: the case runs where the app's own server serves the page.
  test.skip(answer?.headers()['content-security-policy'] === undefined, "This server sends the page with no policy: run the app's own server and name its port in SUPERGLASS_E2E_PORT.")
  await page.waitForFunction(() => !!window.__arch3d?.bridge?.root)
  const address = picture('one')

  const [shape] = await lay(page, address)
  await expect.poll(() => onTheCard(page, shape)).toEqual(THE_PICTURE)

  const { images, frames } = await counted(page)
  expect(images.filter((made) => made === address)).toEqual([])
  expect(frames).toEqual([{ sandbox: 'allow-scripts', hidden: true, address: null }])
  expect(await page.evaluate(() => (window as unknown as { refusedByPolicy: string[] }).refusedByPolicy)).toEqual([])
  expect(said).toEqual([])
})

test('in a browser that gives a frame no process of its own, three frames fail their proofs one after the other, the page draws the picture itself and no frame stays', async ({ baseURL, viewport }) => {
  // A browser that a case starts takes this file's channel unless it names its own: none is the program that the other browser tests run in.
  const browser = await chromium.launch({ channel: undefined })
  try {
    const page = await browser.newPage({ baseURL, viewport })
    const said = saidInRed(page)
    await counting(page)
    await openApp(page)
    const address = picture('one')

    const [shape] = await lay(page, address)
    await expect.poll(() => onTheCard(page, shape)).toEqual(THE_PICTURE)
    await expect.poll(() => framesNow(page)).toBe(0)

    const { images, frames, most } = await counted(page)
    expect(images.filter((made) => made === address)).toEqual([address])
    expect(frames).toEqual(Array.from({ length: 3 }, () => ({ sandbox: 'allow-scripts', hidden: true, address: null })))
    expect(most).toBe(1)
    expect(said).toEqual([])
  } finally {
    await browser.close()
  }
})

/** Has the page keep the text of every SVG that it makes an address of: what the export window's preview shows is read from it. */
async function keepingSvgTexts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (window.top !== window) return
    const made = new Map<string, Blob>()
    Object.assign(window, { madeSvg: made })
    const addressOfBlob = URL.createObjectURL.bind(URL)
    URL.createObjectURL = (source: Blob | MediaSource): string => {
      const address = addressOfBlob(source)
      if (source instanceof Blob && source.type.startsWith('image/svg+xml')) made.set(address, source)
      return address
    }
  })
}

/** Opens the export window on the format SVG, whose preview is the text of the drawing's SVG, shown by the page. */
async function exportAsked(page: Page): Promise<void> {
  await page.evaluate(() => (window.__arch3d.useUI.getState() as { openDialog: (name: string) => void }).openDialog('export'))
  await page.locator('[data-format="svg"]').click()
}

/** The text of the SVG that the export window's preview shows; null while it shows none, or a picture of the view. */
const previewText = (page: Page): Promise<string | null> =>
  page.evaluate(async () => {
    const shown = document.querySelector<HTMLImageElement>('.xd__preview img')
    const text = shown && (window as unknown as { madeSvg: Map<string, Blob> }).madeSvg.get(shown.src)
    return text ? text.text() : null
  })

/**
 * The export window's preview as it lies on the page, in pixels: the height of its box, of its picture and of its
 * line, how much of the picture's height the line covers, and whether the line lies inside the box.
 */
const previewMeasured = (page: Page): Promise<{ box: number; picture: number; line: number; covered: number; lineInside: boolean }> =>
  page.evaluate(() => {
    const [box, picture, line] = ['.xd__preview', '.xd__preview img', '.xd__preview-lacks'].map((part) => document.querySelector(part)!.getBoundingClientRect())
    return { box: box.height, picture: picture.height, line: line.height, covered: Math.max(0, picture.bottom - line.top), lineInside: line.top >= box.top && line.bottom <= box.bottom }
  })

const SVG_PICTURE = 'data:image/svg+xml'
/** A frame's pixels as the page writes them out: a JPEG where no pixel is see-through, a PNG where one is. */
const WRITTEN_JPEG = 'data:image/jpeg;base64,'
const WRITTEN_PNG = 'data:image/png;base64,'
const timesIn = (text: string, word: string): number => text.split(word).length - 1

test('the export window’s preview of an honest drawing is answered from the frame’s drawings for the stage: its text holds their pixels in each picture’s place, the page makes no image of a picture, and no preview lays a frame', async ({ page }) => {
  const said = saidInRed(page)
  await counting(page)
  await keepingSvgTexts(page)
  await openApp(page)
  const addresses = [picture('one'), picture('two')]
  const shapes = await lay(page, ...addresses)
  for (const shape of shapes) await expect.poll(() => onTheCard(page, shape)).toEqual(THE_PICTURE)
  await expect.poll(() => framesNow(page)).toBe(0)

  await exportAsked(page)
  // Each picture is a square of one colour: no pixel of it is see-through, so it is written as a JPEG.
  await expect.poll(() => previewText(page), { timeout: 15_000 }).toContain(WRITTEN_JPEG)
  const text = (await previewText(page))!
  expect(timesIn(text, WRITTEN_JPEG)).toBe(2)
  expect(text).not.toContain(SVG_PICTURE)
  await expect.poll(() => framesNow(page)).toBe(0)
  const first = await counted(page)
  expect(first.images.filter((made) => addresses.includes(made))).toEqual([])
  // One frame drew them for the stage, and the preview is answered from the same drawings.
  expect(first.frames).toHaveLength(1)

  await page.keyboard.press('Escape')
  await expect(page.locator('.xd__preview')).toHaveCount(0)
  await exportAsked(page)
  await expect.poll(() => previewText(page), { timeout: 15_000 }).toContain(WRITTEN_JPEG)
  expect((await counted(page)).frames).toHaveLength(1)
  expect(said).toEqual([])
})

test('a kept drawing with a recording of noise is opened by a fresh page and its export asked at once: the preview waits for the frame and shows a plain slab, the page makes no image of the recording and stays on its turns', async ({ page, browser, baseURL, viewport }) => {
  const recording = noiseRecording(81_000)
  await openApp(page)
  await lay(page, recording)
  const kept = await written(page)

  const context = await browser.newContext({ baseURL, viewport })
  try {
    const fresh = await context.newPage()
    await counting(fresh)
    await keepingSvgTexts(fresh)
    await fresh.addInitScript(
      ({ key, drawing }) => {
        if (window.top === window) window.localStorage.setItem(key, drawing)
      },
      { key: KEPT_UNDER, drawing: kept },
    )
    await openApp(fresh, 'mode=2d')
    await countingGaps(fresh)
    await exportAsked(fresh)

    await expect.poll(() => previewText(fresh), { timeout: 20_000 }).not.toBeNull()
    const text = (await previewText(fresh))!
    expect(text).toContain('Mark 1')
    expect(text).not.toContain(SVG_PICTURE)
    expect(text).not.toContain('<image')
    expect(await longestGap(fresh)).toBeLessThan(AWAY_AT_THE_MOST)
    expect((await counted(fresh)).images.filter((made) => made === recording)).toEqual([])
  } finally {
    await context.close()
  }
})

/** How many pictures a deck and a 3D file of the open drawing hold. */
const heldByFiles = (page: Page): Promise<{ deck: number; model: number }> =>
  page.evaluate(async () => {
    const times = async (format: string, word: string): Promise<number> => (await (await window.__arch3d.exportApi.exportDiagram(format, {})).blob.text()).split(word).length - 1
    // A deck names each of its pictures twice, as every file of a packed folder is named.
    return { deck: (await times('pptx', 'ppt/media/')) / 2, model: await times('glb', '"mimeType":"image/') }
  })

test('a recording of noise that the stage shows is in a deck, a 3D file and the preview, all from the one frame that drew it for the stage, and the door then takes its file', async ({ page }) => {
  test.setTimeout(90_000)
  const said = saidInRed(page)
  await counting(page)
  await keepingSvgTexts(page)
  await openApp(page)
  const without = await heldByFiles(page)
  // A recording that a frame draws well within its time, on a busy machine too: the exports are answered from the
  // stage's drawing, so the case needs no picture at the edge of the frame's time to show it.
  const recording = noiseRecordingText(3_000)
  const [shape] = await lay(page, addressOf(recording))
  await expect.poll(() => onTheCard(page, shape), { timeout: 20_000 }).toMatchObject({ width: 1024, height: 512 })
  await expect.poll(() => framesNow(page)).toBe(0)

  // A deck gains the picture; a 3D file gains the picture and the name that stands under the shape.
  expect(await heldByFiles(page)).toEqual({ deck: without.deck + 1, model: without.model + 2 })
  await exportAsked(page)
  // The recording stands on a see-through ground: it is written as a PNG.
  await expect.poll(() => previewText(page), { timeout: 15_000 }).toContain(WRITTEN_PNG)
  expect(await previewText(page)).not.toContain(SVG_PICTURE)
  expect((await counted(page)).frames).toHaveLength(1)
  expect(await saidByThePage(page)).toEqual([])

  await page.keyboard.press('Escape')
  await expect(page.locator('.xd__preview')).toHaveCount(0)
  await chosenAtTheDoor(page, 'noise.svg', recording)
  await expect.poll(() => imageShapes(page), { timeout: 20_000 }).toHaveLength(2)
  expect(await saidByThePage(page)).not.toContain(tooSlowAtTheDoor('noise.svg'))
  expect((await counted(page)).images.filter((made) => made === addressOf(recording))).toEqual([])
  expect(said).toEqual([])
})

/** A PDF of the open drawing: how many of its pictures it keeps as pixels, and how long it is. */
const madeAsPdf = (page: Page): Promise<{ images: number; bytes: number }> =>
  page.evaluate(async () => {
    const text = new TextDecoder('latin1').decode(await (await window.__arch3d.exportApi.exportDiagram('pdf', {})).blob.arrayBuffer())
    return { images: text.split('/Subtype /Image').length - 1, bytes: text.length }
  })

/** Takes down what the page has said, so that what it says next is read apart. */
const nothingSaidYet = (page: Page): Promise<void> => page.evaluate(() => (window.__arch3d.useUI as unknown as { setState: (state: object) => void }).setState({ toasts: [] }))

test('an export says once, after its file is made, that it left out a picture that the frame gave up; a PDF leaves it out and says so as well', async ({ page }) => {
  const said = saidInRed(page)
  await counting(page)
  await openApp(page)
  const without = await madeAsPdf(page)
  const recording = noiseRecording(81_000)
  const [slab] = await lay(page, recording)
  await expect.poll(() => wordsOnSlab(page, slab), { timeout: 15_000 }).toContain(TOO_SLOW_ON_THE_SLAB)
  // The stage has said its sentence: it is taken down, so that what the export says is read apart.
  await nothingSaidYet(page)
  expect(await saidByThePage(page)).toEqual([])

  await page.evaluate(async () => void (await window.__arch3d.exportApi.exportDiagram('pptx', {})))
  expect(await saidByThePage(page)).toEqual([TOO_SLOW_FOR_THE_FILE])

  // A PDF is converted from a picture's own text, and asks the frame first all the same: the recording's 81,000
  // points are not in it (its slab and its name are), and the page makes no image of the recording.
  await nothingSaidYet(page)
  const pdf = await madeAsPdf(page)
  expect(pdf.images).toBe(without.images)
  expect(pdf.bytes).toBeLessThan(without.bytes + 50_000)
  expect(await saidByThePage(page)).toEqual([TOO_SLOW_FOR_THE_FILE])
  expect((await counted(page)).images.filter((made) => made === recording)).toEqual([])
  expect(said).toEqual([])
})

/** A picture of see-through noise that says so many pixels a side: a frame draws it in a fraction of a second, and no writing of its pixels is short. */
const seeThroughNoise = (side: number, seed: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}"><title>Noise ${seed}</title><filter id="n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="${seed}"/></filter><rect width="${side}" height="${side}" filter="url(#n)"/></svg>`

test('the export window’s preview, with SVG chosen, says in a line of its own how many pictures the sum of its written pictures leaves out of this preview, and the line goes when a preview stands that holds every picture; the page takes a turn of its own between two writings, and the SVG file that is then exported holds every picture as it came', async ({ page }) => {
  test.setTimeout(90_000)
  const said = saidInRed(page)
  await counting(page)
  await keepingSvgTexts(page)
  await openApp(page)
  // Three pictures of noise in shapes of 700 units: each is written 1,200 pixels a side, millions of characters, so
  // that the three together pass what one preview holds: the first is kept and the two after it are left out, and no picture for its own length.
  const pictures = [1, 2, 3].map((seed) => addressOf(seeThroughNoise(1200, seed)))
  const shapes = await layIn(page, 700, ...pictures)
  for (const shape of shapes) await expect.poll(() => onTheCard(page, shape), { timeout: 20_000 }).toMatchObject({ width: 1200, height: 1200 })
  await expect.poll(() => framesNow(page)).toBe(0)

  await countingWritings(page)
  await exportAsked(page)
  await expect.poll(() => previewText(page), { timeout: 20_000 }).toContain(WRITTEN_PNG)
  const text = (await previewText(page))!
  expect(text).not.toContain(SVG_PICTURE)
  expect(timesIn(text, WRITTEN_PNG)).toBe(1)
  expect(text.length).toBeLessThan(8_100_000)
  // The preview says it itself, in a line of its own box under the picture, which takes no room in the window; the page says nothing elsewhere.
  const line = page.locator('.xd__preview-lacks[role="status"]')
  await expect(line).toHaveText(TWO_PAST_THE_SUM_IN_THE_PREVIEW)
  expect(await previewMeasured(page)).toMatchObject({ covered: 0, lineInside: true })
  expect(await saidByThePage(page)).toEqual([])
  // The first picture fits and the second is the one more than the table keeps: two writings, and the page had a turn between them.
  const written = (await writingsOf(page)).filter(({ width, height }) => width === 1200 && height === 1200)
  expect(written.map(({ alone }) => alone)).toEqual([true, true])

  // A picture of the view holds every picture: with PNG chosen the line goes once that preview stands.
  await page.locator('[data-format="png"]').click()
  await expect(line).toHaveText('', { timeout: 20_000 })

  await page.keyboard.press('Escape')
  await expect(page.locator('.xd__preview')).toHaveCount(0)
  const file = await page.evaluate(async () => (await window.__arch3d.exportApi.exportDiagram('svg', {})).blob.text())
  expect(pictures.filter((address) => file.includes(address))).toEqual(pictures)
  // The file left nothing out: nothing is said.
  expect(await saidByThePage(page)).toEqual([])
  expect(said).toEqual([])
})

test('at 1280 by 720, with a PDF chosen, the line of the preview stands under the picture in the preview’s own box: the box keeps its height, the picture keeps 48 pixels of it, and the line, one line of text with the whole sentence as its title, covers nothing of the picture', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page)
  // Three pictures past what one preview holds, as in the case above: two of them are left out, and the line says so.
  const shapes = await layIn(page, 700, ...[1, 2, 3].map((seed) => addressOf(seeThroughNoise(1200, seed))))
  for (const shape of shapes) await expect.poll(() => onTheCard(page, shape), { timeout: 20_000 }).toMatchObject({ width: 1200, height: 1200 })
  await exportAsked(page)
  const line = page.locator('.xd__preview-lacks[role="status"]')
  // A picture of the view holds every picture: the line says nothing, and the box of the PDF's preview is measured without it.
  await page.locator('[data-format="png"]').click()
  await expect(line).toHaveText('', { timeout: 20_000 })
  await page.locator('[data-format="pdf"]').click()
  const silent = await previewMeasured(page)
  await expect(line).toHaveText(TWO_PAST_THE_SUM_IN_THE_PREVIEW, { timeout: 20_000 })
  await expect(line).toHaveAttribute('title', TWO_PAST_THE_SUM_IN_THE_PREVIEW)
  const speaking = await previewMeasured(page)
  expect(speaking).toMatchObject({ box: silent.box, covered: 0, lineInside: true })
  expect(speaking.picture).toBeGreaterThanOrEqual(48)
  // One line of text of 12 pixels with its room and its border.
  expect(speaking.line).toBeLessThan(28)
})

test('with a PDF chosen, the line of the preview says of a photo that a PDF cannot hold as it is stored that it will not be in the PDF; with a PNG chosen it says nothing', async ({ page }) => {
  await openApp(page)
  await lay(page, PHOTO_A_PDF_DOES_NOT_TAKE)
  await exportAsked(page)
  const line = page.locator('.xd__preview-lacks[role="status"]')
  await page.locator('[data-format="pdf"]').click()
  await expect(line).toHaveText(NOT_IN_THE_PDF, { timeout: 20_000 })
  await expect(line).toHaveAttribute('title', NOT_IN_THE_PDF)
  // A picture of the view is no PDF: the line goes once that preview stands.
  await page.locator('[data-format="png"]').click()
  await expect(line).toHaveText('', { timeout: 20_000 })
  expect(await saidByThePage(page)).toEqual([])
})

/** A picture of 306 characters that is noise in every pixel: a frame draws it in a few milliseconds, and no writing of its pixels is short. */
const NOISE_IN_EVERY_PIXEL =
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><title>Noise 1</title><filter id="n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="1"/></filter><rect width="400" height="400" filter="url(#n)"/></svg>'

test('a picture of noise in every pixel is written once, at the size of its place: the preview’s text stays short; a PDF holds the pixels that the frame packed of it, and the page makes no image of its text', async ({ page }) => {
  const said = saidInRed(page)
  await counting(page)
  await keepingSvgTexts(page)
  await openApp(page)
  const without = await madeAsPdf(page)
  const [shape] = await lay(page, addressOf(NOISE_IN_EVERY_PIXEL))
  await expect.poll(() => onTheCard(page, shape), { timeout: 15_000 }).toMatchObject({ width: 400, height: 400 })
  await expect.poll(() => framesNow(page)).toBe(0)

  await countingWritings(page)
  await exportAsked(page)
  await expect.poll(() => previewText(page), { timeout: 15_000 }).toContain('data:image/')
  const text = (await previewText(page))!
  expect(text).not.toContain(SVG_PICTURE)
  // The shape is 120 units a side, so the picture is written within 240 pixels a side: the frame's 400 written whole were a megabyte.
  expect(text.length).toBeLessThan(600_000)
  const written = (await writingsOf(page)).filter(({ width, height }) => width === height && width > 200 && width <= 240)
  expect(written.map(({ alone }) => alone)).toEqual([true])

  await page.keyboard.press('Escape')
  await expect(page.locator('.xd__preview')).toHaveCount(0)
  // The picture holds a filter, which the PDF's converter does not draw: it goes in as the pixels that the frame
  // packed, an image and its see-through mask.
  const pdf = await madeAsPdf(page)
  expect(pdf.images).toBe(without.images + 2)
  expect(pdf.bytes).toBeGreaterThan(without.bytes)
  expect((await counted(page)).images.filter((made) => made === addressOf(NOISE_IN_EVERY_PIXEL))).toEqual([])
  expect(await saidByThePage(page)).toEqual([])
  expect(said).toEqual([])
})

/** An address of another place, as a picture's text may name one. */
const ANOTHER_PLACE = 'https://other-place.example'

test('a PDF of a picture whose text names an image of another place asks for nothing there: the picture goes in as the pixels that the frame drew, without that image, as on the stage, and the PDF is made', async ({ page }) => {
  const said = saidInRed(page)
  const asked: string[] = []
  // Whatever the page asked of that place would end here: nothing leaves this machine.
  await page.route(`${ANOTHER_PLACE}/**`, (route) => {
    asked.push(route.request().url())
    return route.abort()
  })
  await counting(page)
  await openApp(page)
  const without = await madeAsPdf(page)
  const text = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" fill="#1c7ed6"/><image href="${ANOTHER_PLACE}/mark.png" width="8" height="8"/></svg>`
  const [shape] = await lay(page, addressOf(text))
  await expect.poll(() => onTheCard(page, shape)).toEqual(THE_PICTURE)
  await expect.poll(() => framesNow(page)).toBe(0)

  const pdf = await madeAsPdf(page)
  expect(pdf.bytes).toBeGreaterThan(without.bytes)
  // The picture holds an image inside: it is one image in the PDF, with no see-through pixel.
  expect(pdf.images).toBe(without.images + 1)
  expect(asked).toEqual([])
  expect((await counted(page)).images.filter((made) => made.startsWith(ANOTHER_PLACE))).toEqual([])
  expect(await saidByThePage(page)).toEqual([])
  expect(said).toEqual([])
})

/** A picture of soft edges and a half see-through band, 96 by 64, on the ground that a case gives it. */
const bands = (ground: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="64" viewBox="0 0 96 64">${ground}<circle cx="30" cy="32" r="22" fill="#1c7ed6"/><rect x="40" y="8" width="48" height="20" fill="#e8590c" fill-opacity="0.5"/><path d="M8 56L88 40" stroke="#2f9e44" stroke-width="5"/></svg>`

/** Has the page keep, from its first script on, the text that each frame it lays is handed: the room's own page, as the app hands it over. */
async function keepingFrameTexts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (window.top !== window) return
    const texts: string[] = []
    Object.assign(window, { frameTexts: texts })
    const own = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'srcdoc')!
    Object.defineProperty(HTMLIFrameElement.prototype, 'srcdoc', {
      ...own,
      set(this: HTMLIFrameElement, text: string) {
        texts.push(text)
        own.set!.call(this, text)
      },
    })
  })
}

/**
 * What a frame of the text `room`, laid as the app lays one (scripts alone, one port), answers for one picture
 * that it is asked twice at a size: as pixels, then packed. The packed parts are unpacked here, in the case alone,
 * and held against the pixels: how many pixels differ in a colour, how many in the mask, and how many are see-through.
 */
const packedAgainstItsPixels = (page: Page, room: string, picture: string, width: number, height: number) =>
  page.evaluate(
    async ({ text, address, size }) => {
      const frame = document.createElement('iframe')
      frame.setAttribute('sandbox', 'allow-scripts')
      frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
      const { port1, port2 } = new MessageChannel()
      let take: (word: Record<string, unknown>) => void = () => {}
      port1.onmessage = (event) => take(event.data)
      frame.addEventListener('load', () => frame.contentWindow?.postMessage('port', '*', [port2]), { once: true })
      frame.srcdoc = text
      document.body.appendChild(frame)
      let n = 0
      const ask = (body: object): Promise<Record<string, unknown>> =>
        new Promise((answered) => {
          take = answered
          port1.postMessage({ n: (n += 1), ...body })
        })
      await ask({ here: true })
      await ask({ picture: address })
      const drawn = await ask(size)
      await ask({ picture: address })
      const packed = await ask({ ...size, packed: true })
      frame.remove()
      const unpacked = async (part: unknown): Promise<Uint8Array | null> =>
        part instanceof ArrayBuffer ? new Uint8Array(await new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()) : null
      const rgba = new Uint8Array(drawn.pixels as ArrayBuffer)
      const colours = await unpacked(packed.colours)
      const mask = await unpacked(packed.mask)
      const differ = { colours: 0, mask: 0 }
      let seeThrough = 0
      for (let at = 0; at < size.width * size.height; at += 1) {
        if ([0, 1, 2].some((part) => colours?.[at * 3 + part] !== rgba[at * 4 + part])) differ.colours += 1
        if (mask !== null && mask[at] !== rgba[at * 4 + 3]) differ.mask += 1
        if (rgba[at * 4 + 3] < 255) seeThrough += 1
      }
      return { said: Object.keys(packed).sort(), width: packed.width, height: packed.height, colours: colours?.length ?? null, mask: mask?.length ?? null, differ, seeThrough }
    },
    { text: room, address: picture, size: { width, height } },
  )

test('the frame packs a drawing where it is asked to: its colours and its mask, unpacked in the case, are the pixels that it hands over for the same ask unpacked, and a drawing without a see-through pixel has no mask', async ({ page }) => {
  const said = saidInRed(page)
  await keepingFrameTexts(page)
  await openApp(page)
  // The app lays its frame for a picture of the stage: the case asks a frame of that very text.
  const [shape] = await lay(page, picture('before the packed asks'))
  await expect.poll(() => onTheCard(page, shape)).toEqual(THE_PICTURE)
  const room = await page.evaluate(() => (window as unknown as { frameTexts: string[] }).frameTexts[0])
  expect(room).toContain('<title>Picture room</title>')

  const seeThrough = await packedAgainstItsPixels(page, room, addressOf(bands('')), 192, 128)
  expect(seeThrough).toMatchObject({ said: ['colours', 'height', 'mask', 'n', 'width'], width: 192, height: 128, colours: 192 * 128 * 3, mask: 192 * 128, differ: { colours: 0, mask: 0 } })
  expect(seeThrough.seeThrough).toBeGreaterThan(0)

  const onAGround = await packedAgainstItsPixels(page, room, addressOf(bands('<rect width="96" height="64" fill="#ffffff"/>')), 192, 128)
  expect(onAGround).toMatchObject({ width: 192, height: 128, colours: 192 * 128 * 3, mask: null, differ: { colours: 0, mask: 0 }, seeThrough: 0 })
  expect(said).toEqual([])
})
