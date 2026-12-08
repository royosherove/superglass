import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** A file of the app as it is written, from the repository's root. */
const source = (path: string): string => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8')

describe('the room’s two lines in files that are not its own', () => {
  it('is mounted ONCE inside the canvas: one pass a frame, however many things are declared', () => {
    const canvas = source('src/scene/SceneCanvas.tsx')
    expect(canvas.match(/<RoomPass \/>/g)).toHaveLength(1)
    expect(canvas).toContain("import { RoomPass } from './stageRoom/RoomPass'")
    // Inside the element the canvas draws: it stands with the reader of the frame's size, before the content.
    expect(canvas.indexOf('<RoomPass />')).toBeGreaterThan(canvas.indexOf('<StageFrameReader />'))
    expect(canvas.indexOf('<RoomPass />')).toBeLessThan(canvas.indexOf('<StageContent>'))
  })

  it('answers its last pass at `window.__arch3d.stageRoom`, asked anew at every reading', () => {
    expect(source('src/app/boot.ts')).toContain('get stageRoom() { return room.last() }')
  })

  it('runs the pass once in a frame, and the settling once after it', () => {
    const run = source('src/scene/stageRoom/RoomPass.tsx')
    expect(run.match(/useFrame\(room\.pass, ROOM_FRAME_PRIORITY\)/g)).toHaveLength(1)
    expect(run.match(/addAfterEffect\(room\.settle\)/g)).toHaveLength(1)
  })

  it('says what is in sight for as long as the stage lives: with no bar over a selection on the page the room still knows the shapes', () => {
    const run = source('src/scene/stageRoom/RoomPass.tsx')
    expect(run.match(/useEffect\(\(\) => room\.sightSays\(sightSays\), \[\]\)/g)).toHaveLength(1)
    expect(run).toContain("import { sightSays } from '../../ui/stageRoom/barInRoom'")
  })
})
