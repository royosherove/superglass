import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { RESET } from '../src/ui/settings/words.ts'
import { homeLoopCount, homeLoopReach, openApp, openSettingsHeading, toSettingsTab, viewAtRest } from './helpers.ts'
import { PLAY_KEY, pressChord } from './keys.ts'

/**
 * Which trip of a loop stands as its arch in the 3D view. As the app opens it is the way out, with the way back
 * as the dashed curve on the floor; "The way back" in Settings, on "Look", turns the two round. A person looks at
 * the longest loop of "One change, five loops", from "Coding agent" to "Merge queue", at 1,280 by 800, with real
 * keys, in each interface.
 */

test.use({ viewport: { width: 1280, height: 800 } })

const INTERFACES = { advanced: 'app=basic&sample=five-loops&mode=3d', simple: 'app=basic&sample=five-loops&mode=3d&shell=lean' }
const KEY = 'superglass.loopArch'
const HEADING = 'The arch of a loop is'

type Point = [x: number, y: number, z: number]
type Flat = { x: number; z: number }

interface Drawn {
  name: string
  geometry: { attributes: { instanceStart: { data: { array: Float32Array } } } }
  instanceMatrix: { array: Float32Array }
  count: number
  visible: boolean
}
interface DrawnLoops {
  children: Drawn[]
  getObjectByName(name: string): Drawn | undefined
  userData: { homeLoopsDrawn?: Map<string, { sheaf: string; firstPiece: number; pieces: number; firstHead: number; heads: number; firstShadow: number; shadows: number }> }
}

/** The ids of the loops that the stage draws, from its own table. */
const loopIds = (page: Page): Promise<string[]> =>
  page.evaluate(() => [...((window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): DrawnLoops | undefined }).getObjectByName('home-loops')?.userData.homeLoopsDrawn?.keys() ?? [])])

/** Where a shape of this name stands on the floor. */
const shapeNamed = (page: Page, label: string): Promise<Flat> =>
  page.evaluate((name) => {
    const found = Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { label: string; position: { x: number; z: number } }>).find((one) => one.label === name)!
    return { x: found.position.x, z: found.position.z }
  }, label)

/**
 * What the stage draws of a loop right now: the points of its solid line in the order they are drawn, the points
 * of its dashed line, and the tips of its arrowheads that have a size.
 */
const loopDrawn = (page: Page, id: string): Promise<{ solid: Point[]; dashed: Point[]; heads: Point[] }> =>
  page.evaluate((loopId) => {
    const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): DrawnLoops | undefined }).getObjectByName('home-loops')!
    const stands = loops.userData.homeLoopsDrawn!.get(loopId)!
    const points = (name: string, first: number, pieces: number): Point[] => {
      const all = loops.getObjectByName(`${name}:${stands.sheaf}`)?.geometry.attributes.instanceStart.data.array
      const found: Point[] = []
      // A piece is six numbers: where it begins and where it ends.
      for (let at = first * 6; all && at < (first + pieces) * 6; at += 3) found.push([all[at], all[at + 1], all[at + 2]])
      return found
    }
    const placed = loops.getObjectByName(`home-loop-heads:${stands.sheaf}`)?.instanceMatrix.array
    const heads: Point[] = []
    for (let head = stands.firstHead; placed && head < stands.firstHead + stands.heads; head++) {
      const first = head * 16
      if (Math.hypot(placed[first + 4], placed[first + 5], placed[first + 6]) > 0) heads.push([placed[first + 12], placed[first + 13], placed[first + 14]])
    }
    return { solid: points('home-loop-lines', stands.firstPiece, stands.pieces), dashed: points('home-loop-shadows', stands.firstShadow, stands.shadows), heads }
  }, id)

const gap = ([x, , z]: Point, to: Flat): number => Math.hypot(x - to.x, z - to.z)
const nearer = (point: Point, one: Flat, other: Flat): boolean => gap(point, one) < gap(point, other)
/** On which side of the line from one shape to the other a point lies, seen from above: 1 or -1. */
const sideOf = ([x, , z]: Point, from: Flat, to: Flat): number => Math.sign((to.x - from.x) * (z - from.z) - (to.z - from.z) * (x - from.x))

/**
 * Which way the small arrowheads go while it plays, read in the page frame by frame until some were seen moving
 * over the floor and some on it: for each, whether it came nearer to a place or went away from it.
 */
const travelSeen = (page: Page, place: Flat): Promise<{ over: number[]; onFloor: number[] }> =>
  page.evaluate(
    ({ x, z }) =>
      new Promise<{ over: number[]; onFloor: number[] }>((resolve) => {
        const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): DrawnLoops | undefined }).getObjectByName('home-loops')!
        const seen = { over: [] as number[], onFloor: [] as number[] }
        let before = new Map<string, Point>()
        let floor = Infinity
        let frames = 0
        const look = (): void => {
          const now = new Map<string, Point>()
          for (const mesh of loops.children) {
            if (!mesh.name.startsWith('home-loop-travellers:') || !mesh.visible) continue
            const placed = mesh.instanceMatrix.array
            for (let first = 0; first < mesh.count * 16; first += 16) {
              if (Math.hypot(placed[first + 4], placed[first + 5], placed[first + 6]) > 0) now.set(`${mesh.name}:${first}`, [placed[first + 12], placed[first + 13], placed[first + 14]])
            }
          }
          for (const [, [, y]] of now) floor = Math.min(floor, y)
          for (const [which, [nowX, nowY, nowZ]] of now) {
            const was = before.get(which)
            // One that came round to the start of its lap, or changed its half, is not held against where it was.
            if (!was || Math.hypot(nowX - was[0], nowY - was[1], nowZ - was[2]) > 12 || (was[1] > floor + 0.5) !== (nowY > floor + 0.5)) continue
            const went = Math.hypot(nowX - x, nowZ - z) - Math.hypot(was[0] - x, was[2] - z)
            if (Math.abs(went) > 0.01) (nowY > floor + 0.5 ? seen.over : seen.onFloor).push(Math.sign(went))
          }
          before = now
          if (++frames < 600 && (seen.over.length < 20 || seen.onFloor.length < 20)) requestAnimationFrame(look)
          else resolve(seen)
        }
        requestAnimationFrame(look)
      }),
    place,
  )

interface Noted {
  frames: { solid: number; dashed: number }[]
  end(): { solid: number; dashed: number }[]
}

/**
 * Notes in the page, right after every frame that the stage draws from now on, the highest point of a loop's
 * solid line and of its dashed line. `heightsNoted` ends it.
 */
const noteHeights = (page: Page, id: string): Promise<void> =>
  page.evaluate((loopId) => {
    const root = window.__app.bridge.root!
    const frames: { solid: number; dashed: number }[] = []
    const draw = root.gl.render
    const top = (loops: DrawnLoops, name: string, sheaf: string, first: number, pieces: number): number => {
      const all = loops.getObjectByName(`${name}:${sheaf}`)?.geometry.attributes.instanceStart.data.array
      let most = -Infinity
      for (let at = first * 6 + 1; all && at < (first + pieces) * 6; at += 3) most = Math.max(most, all[at])
      return most
    }
    root.gl.render = function (this: typeof root.gl, ...frame: Parameters<typeof draw>) {
      draw.apply(this, frame)
      const loops = (root.scene as unknown as { getObjectByName(name: string): DrawnLoops | undefined }).getObjectByName('home-loops')
      const stands = loops?.userData.homeLoopsDrawn?.get(loopId)
      if (loops && stands) frames.push({ solid: top(loops, 'home-loop-lines', stands.sheaf, stands.firstPiece, stands.pieces), dashed: top(loops, 'home-loop-shadows', stands.sheaf, stands.firstShadow, stands.shadows) })
    }
    const noted: Noted = {
      frames,
      end: () => {
        root.gl.render = draw
        return frames
      },
    }
    ;(window as unknown as { loopHeightsNoted: Noted }).loopHeightsNoted = noted
  }, id)

/** How many frames the stage drew since `noteHeights`. */
const framesNoted = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { loopHeightsNoted: Noted }).loopHeightsNoted.frames.length)

/** What was noted since `noteHeights`, and no more is noted. */
const heightsNoted = (page: Page): Promise<{ solid: number; dashed: number }[]> => page.evaluate(() => (window as unknown as { loopHeightsNoted: Noted }).loopHeightsNoted.end())

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`in the 3D view the arch of a loop is its way out and the dashed curve on the floor its way back, at rest, during Play and through the switch of views; The way back in Settings turns the two round at once, and Reset this tab to defaults turns them again; the choice is kept in the browser, not in the drawing (the ${name} UI)`, async ({ page }) => {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    await expect.poll(() => homeLoopCount(page)).toBe(5)
    const [home, end] = [await shapeNamed(page, 'Coding agent'), await shapeNamed(page, 'Merge queue')]
    // The longest of the five loops is the one to "Merge queue".
    const reaches = await Promise.all((await loopIds(page)).map(async (id) => ({ id, width: (await homeLoopReach(page, id))?.width ?? 0 })))
    const { id } = reaches.reduce((longest, one) => (one.width > longest.width ? one : longest))
    const kept = () => page.evaluate((key) => window.localStorage.getItem(key), KEY)
    const drawing = () => page.evaluate(() => JSON.stringify([window.__app.useDoc.getState().doc, window.__app.useDoc.getState().past.length]))

    /** At rest in the 3D view: the arch leaves `from` and lands on `to` with its arrowhead there, and the dashed curve ends at `from` with its arrowhead. Returns the side of the pair that the dashed curve lies on. */
    const standsAsArch = async (from: Flat, to: Flat): Promise<number> => {
      const { solid, dashed, heads } = await loopDrawn(page, id)
      const floor = Math.min(...dashed.map(([, y]) => y))
      expect(Math.min(...solid.map(([, y]) => y))).toBeGreaterThan(floor)
      expect([nearer(solid[0], from, to), nearer(solid[solid.length - 1], to, from)]).toEqual([true, true])
      expect(dashed.every(([, y]) => y === floor)).toBe(true)
      expect([nearer(dashed[0], to, from), nearer(dashed[dashed.length - 1], from, to)]).toEqual([true, true])
      const [onFloor, onArch] = [heads.filter(([, y]) => y === floor), heads.filter(([, y]) => y > floor)]
      expect([onFloor.length, onArch.length]).toEqual([1, 1])
      expect([nearer(onArch[0], to, from), nearer(onFloor[0], from, to)]).toEqual([true, true])
      return sideOf(dashed[Math.floor(dashed.length / 2)], home, end)
    }
    /** While it plays: over the arch the small arrowheads go away from `from`, and on the floor they come toward it. */
    const playsFrom = async (from: Flat): Promise<void> => {
      await page.keyboard.press(PLAY_KEY)
      const { over, onFloor } = await travelSeen(page, from)
      expect([over.length >= 20, onFloor.length >= 20]).toEqual([true, true])
      expect([over.every((went) => went > 0), onFloor.every((went) => went < 0)]).toEqual([true, true])
      await page.keyboard.press(PLAY_KEY)
    }
    /** To the 2D view and back: the ring is whole on the floor there, and toward 3D the half that stands goes up and never comes down while no point of the other leaves the floor. Returns the sides of the two halves in the 2D view. */
    const throughTheSwitch = async (): Promise<{ wayOut: number; wayBack: number }> => {
      await pressChord(page, '2', 'windows')
      await viewAtRest(page)
      const flat = await loopDrawn(page, id)
      const floor = flat.solid[0][1]
      expect([flat.solid.every(([, y]) => y === floor), flat.dashed.length]).toEqual([true, 0])
      // The ring runs from the home out to the end and back: a quarter along is on the way out, three quarters on the way back.
      const sides = { wayOut: sideOf(flat.solid[Math.floor(flat.solid.length / 4)], home, end), wayBack: sideOf(flat.solid[Math.floor((3 * flat.solid.length) / 4)], home, end) }
      expect(sides.wayOut).toBe(-sides.wayBack)
      await noteHeights(page, id)
      await pressChord(page, '3', 'windows')
      await viewAtRest(page)
      const noted = await heightsNoted(page)
      const tops = noted.map((frame) => frame.solid)
      expect(tops.length).toBeGreaterThan(3)
      expect(tops.every((top, at) => at === 0 || top >= tops[at - 1] - 0.01)).toBe(true)
      expect(tops[tops.length - 1]).toBeGreaterThan(floor + 20)
      expect(noted.every((frame) => frame.dashed === -Infinity || Math.abs(frame.dashed - floor) < 0.01)).toBe(true)
      return sides
    }

    // AS THE APP OPENS: the arch is the way out, and nothing is kept.
    expect(await kept()).toBeNull()
    const backSide = await standsAsArch(home, end)
    await playsFrom(home)
    const sides = await throughTheSwitch()
    expect(backSide).toBe(sides.wayBack)
    expect(await standsAsArch(home, end)).toBe(backSide)

    // SETTINGS, "Look": Tab reaches the two choices, an arrow key chooses, and the stage follows behind the dialog.
    const was = await drawing()
    const keysKept = await page.evaluate(() => window.localStorage.length)
    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Look')
    await openSettingsHeading(page, '3D view')
    const choices = page.getByRole('radiogroup', { name: HEADING })
    for (let stop = 0; stop < 12 && !(await choices.evaluate((group) => group.contains(document.activeElement))); stop++) await page.keyboard.press('Tab')
    await expect(choices.getByRole('radio', { name: 'The way out' })).toBeFocused()
    await noteHeights(page, id)
    await page.keyboard.press('ArrowRight')
    await expect(choices.getByRole('radio', { name: 'The way back' })).toHaveAttribute('aria-checked', 'true')
    await expect(page.locator('[data-settings-part="loopArch"] p')).toHaveText('The other way is the dashed line on the floor.')
    await expect.poll(async () => nearer((await loopDrawn(page, id)).solid[0], end, home)).toBe(true)
    // The stage asked for a frame that shows it: one is drawn behind the dialog with nothing else moving.
    await expect.poll(() => framesNoted(page)).toBeGreaterThan(0)
    await heightsNoted(page)
    expect(await standsAsArch(end, home)).toBe(sides.wayOut)
    expect(await drawing()).toBe(was)
    expect([await kept(), await page.evaluate(() => window.localStorage.length)]).toEqual(['{"trip":"wayBack"}', keysKept + 1])
    await page.locator('.k-dialog.settings').getByRole('button', { name: 'Done', exact: true }).click()
    await expect(page.locator('.k-dialog.settings')).toHaveCount(0)
    await playsFrom(end)
    await throughTheSwitch()
    expect(await standsAsArch(end, home)).toBe(sides.wayOut)

    // A RELOAD: still the way back, from what the browser keeps.
    await page.reload()
    await page.waitForFunction(() => !!window.__app?.bridge?.root)
    await viewAtRest(page)
    await expect.poll(() => homeLoopCount(page)).toBe(5)
    expect(await standsAsArch(end, home)).toBe(sides.wayOut)

    // "Reset this tab to defaults" on "Look": the way out again, and the key is gone.
    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Look')
    await page.locator('.k-dialog.settings').getByRole('button', { name: RESET, exact: true }).click()
    await openSettingsHeading(page, '3D view')
    await expect(choices.getByRole('radio', { name: 'The way out' })).toHaveAttribute('aria-checked', 'true')
    await expect.poll(async () => nearer((await loopDrawn(page, id)).solid[0], home, end)).toBe(true)
    expect(await standsAsArch(home, end)).toBe(backSide)
    expect(await kept()).toBeNull()
    expect(errors).toEqual([])
  })
}
