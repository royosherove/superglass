import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { importsOf, loadedWith, sourcesOf } from '../../testing/imports'
import { STAGE_PARTS } from './viewerParts'

const read = (file: string): string => readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8')

/** The components that a source text mounts: every tag that begins with a capital letter. */
const mounted = (text: string): string[] => [...new Set([...text.matchAll(/(?<![\w.])<([A-Z]\w*)/g)].map((tag) => tag[1]))]

const APP_STAGE = read('src/scene/SceneCanvas.tsx')
const STILL_STAGE = read('src/embed/viewer/StillStage.tsx')
/** What the app's stage mounts: the tags of its composition root, from its first line to the end of the file. */
const partsOfTheApp = mounted(APP_STAGE.slice(APP_STAGE.indexOf('export function SceneCanvas()')))
const carried = Object.keys(STAGE_PARTS).filter((part) => STAGE_PARTS[part] === 'in the viewer')

describe('the parts of the stage, each said once for the viewer', () => {
  it('reads the composition root of the app', () => {
    expect(partsOfTheApp).toContain('InteractionLayer')
    expect(partsOfTheApp.length).toBeGreaterThan(30)
  })

  it.each(partsOfTheApp)('%s, a part of the app’s stage, is said to be in the viewer or not in the viewer', (part) => {
    expect(Object.keys(STAGE_PARTS), `${part} is a part of the stage that src/embed/viewer/viewerParts.ts does not name: say whether the still stage carries it`).toContain(part)
  })

  it('names no part that the app’s stage does not mount', () => {
    expect(Object.keys(STAGE_PARTS).filter((part) => !partsOfTheApp.includes(part))).toEqual([])
  })

  it('the still stage mounts the parts that are in the viewer, and no other', () => {
    expect(mounted(STILL_STAGE).sort()).toEqual([...carried].sort())
  })

  it.each(['const GL_OPTIONS = ', 'const CAMERA = ', '<Canvas frameloop='])('the still stage draws on the same surface as the app: the line "%s…" is the app’s to the letter', (begins) => {
    const line = APP_STAGE.split('\n').find((text) => text.trim().startsWith(begins))
    expect(line).toBeDefined()
    expect(STILL_STAGE.split('\n').map((text) => text.trim())).toContain(line?.trim())
  })
})

describe('what is laid once on the stage', () => {
  it.each([
    ['the app', APP_STAGE],
    ['the still stage', STILL_STAGE],
  ])('the canvas of %s asks for a stencil buffer: without one what is laid once on the stage marks nothing', (_, stage) => {
    const options = stage.split('\n').find((text) => text.startsWith('const GL_OPTIONS = '))
    expect(options).toMatch(/[{ ]stencil: true[, ]/)
  })
})

describe('the names on the still stage', () => {
  // The stage paints a name with the faces of the label font that the page has: a page that has the slanted ones alone paints every name slanted.
  const facesOf = (file: string) => importsOf(file).map((line) => line.from).filter((from) => from.startsWith('@fontsource/barlow-semi-condensed/'))

  it('the still stage brings every face of the label font that the start of the app brings', () => {
    expect(facesOf('src/main.tsx').length).toBeGreaterThan(0)
    expect(facesOf('src/embed/viewer/StillStage.tsx')).toEqual(facesOf('src/main.tsx'))
  })
})

describe('the viewer and the app', () => {
  // The app asks the bound of the still stage where it makes a block, so that the bound is said in one place. The file imports nothing: the app loads no other file of the viewer with it.
  const BOUND = 'src/embed/viewer/stillBound.ts'

  it('nothing that the app loads, at once or later, is a file of the viewer, but for the bound of the still stage', () => {
    expect(loadedWith('src/main.tsx').files.filter((file) => file.startsWith('src/embed/viewer/') && file !== BOUND)).toEqual([])
  })

  it('the bound of the still stage, which the app may load, imports nothing', () => {
    expect(importsOf(BOUND)).toEqual([])
  })

  it('the page of the app names no file of the viewer', () => {
    expect(read('index.html')).not.toContain('embed')
  })

  it('the app never holds the drawing read only: outside the viewer no file holds the name of the door, however it would import it, and the store declares it and never calls it', () => {
    const named = sourcesOf('src').filter((file) => /\bholdReadOnly\b/.test(read(file)))
    expect(named.filter((file) => !file.startsWith('src/embed/viewer/'))).toEqual(['src/store/docStore.ts'])
    expect(read('src/store/docStore.ts').match(/\bholdReadOnly\s*\(/g)).toEqual(['holdReadOnly('])
    expect(named).toContain('src/embed/viewer/holdStill.ts')
  })

  it('the still stage loads neither the start of the app nor its stage with the parts that edit', () => {
    const { files } = loadedWith('src/embed/viewer/StillStage.tsx')
    for (const file of ['src/main.tsx', 'src/App.tsx', 'src/app/boot.ts', 'src/scene/SceneCanvas.tsx', 'src/scene/InteractionLayer.tsx', 'src/scene/interaction/InteractionOverlay.tsx', 'src/scene/SceneOverlay.tsx']) expect(files, file).not.toContain(file)
  })

  it.each(['src/embed/viewer/StillStage.tsx', 'src/embed/viewer/holdStill.ts'])('%s names no command, no key of the app, no server and no agent', (file) => {
    const from = importsOf(file).map((line) => line.from)
    expect(from.filter((path) => /\/(commands|remote|app|persistence|agent)(\/|$)/.test(path))).toEqual([])
  })
})
