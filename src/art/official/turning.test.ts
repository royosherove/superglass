// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../../api/ops'
import { copySelection, pasteFragment } from '../../commands/clipboard'
import { parseFragment } from '../../commands/fragment'
import { runCommand } from '../../commands/registry'
import { registerAllCommands } from '../../commands/defs/index'
import { node, resetApp, sampleDocument, select, toasts } from '../../commands/defs/testkit'
import { exportDiagram } from '../../export'
import { createNode } from '../../model/defaults'
import { parseDocument, serializeDocument } from '../../model/validate'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { CLASSIC_THEME, hasOfficialArt, shapeThemes } from '../registry'

/**
 * An AWS icon is not turned (AWS's own rule for its icons: "DON'T: flip or rotate icons"). The two commands
 * that turn a selection pass over a shape drawn with an official picture; one that was turned in a diagram
 * saved before stays turned until a person straightens it; and a shape that was turned as a plain shape, in
 * Classic, arrives upright when it becomes an AWS icon.
 */

const SENTENCE = "AWS's icons are not turned."

/** The commands' usual three boxes (a, b, c) in Icon tiles, with AWS Bedrock beside them. */
function withBedrock(theme = 'tiles'): ArchDocument {
  const doc = sampleDocument()
  doc.settings.shapeTheme = theme
  doc.nodes.aws = createNode({ id: 'aws', layerId: 'base', concept: 'bedrock', theme, x: 0, z: 300 })
  return doc
}

beforeAll(() => {
  registerAllCommands()
})

beforeEach(() => {
  resetApp(withBedrock())
})

describe('Rotate right and Rotate left', () => {
  it('turn nothing and say so where the one selected shape is an AWS icon', () => {
    expect(hasOfficialArt(node('aws'))).toBe(true)
    select(['aws'])
    runCommand('arrange.rotateCw')
    expect(node('aws').rotation).toBe(0)
    expect(toasts()).toEqual([SENTENCE])
    runCommand('arrange.rotateCcw')
    expect(node('aws').rotation).toBe(0)
    expect(toasts()).toEqual([SENTENCE])
  })

  it('turn the other shapes of a mixed selection only, and say nothing', () => {
    select(['aws', 'a'])
    runCommand('arrange.rotateCw')
    expect(node('a').rotation).toBe(15)
    expect(node('aws').rotation).toBe(0)
    runCommand('arrange.rotateCcw')
    runCommand('arrange.rotateCcw')
    expect(node('a').rotation).toBe(-15)
    expect(node('aws').rotation).toBe(0)
    expect(toasts()).not.toContain(SENTENCE)
  })

  it('turn a shape of the catalogue as ever', () => {
    select(['a'])
    runCommand('arrange.rotateCw')
    expect(node('a').rotation).toBe(15)
    expect(toasts()).toEqual([])
  })

  it('turn the same concept in Classic, where it is a plain shape', () => {
    resetApp(withBedrock('classic'))
    expect(node('aws').kind).toBe('roundedBox')
    expect(hasOfficialArt(node('aws'))).toBe(false)
    select(['aws'])
    runCommand('arrange.rotateCw')
    expect(node('aws').rotation).toBe(15)
    expect(toasts()).toEqual([])
  })
})

describe('a Bedrock that was turned by 30 degrees in a diagram saved before', () => {
  const saved = (): ArchDocument => {
    const doc = withBedrock()
    doc.nodes.aws = { ...doc.nodes.aws, rotation: 30, style: { ...doc.nodes.aws.style, fill: '#ff9900' } }
    return parseDocument(JSON.parse(serializeDocument(doc))).doc
  }

  it('opens as it was saved: turned, an artwork shape, with nothing repaired', () => {
    const doc = withBedrock()
    doc.nodes.aws = { ...doc.nodes.aws, rotation: 30, style: { ...doc.nodes.aws.style, fill: '#ff9900' } }
    const read = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(read.warnings ?? []).toEqual([])
    expect(read.doc.nodes.aws).toMatchObject({ kind: 'art', art: 'tiles/bedrock', rotation: 30, size: { width: 100, depth: 100, height: 20 } })
    expect(read.doc.nodes.aws.style.fill).toBe('#ff9900')
  })

  it('is drawn turned, in AWS\'s colours', async () => {
    useDoc.getState().setDocument(saved())
    const svg = await (await exportDiagram('svg', { embedFont: false })).blob.text()
    // What is drawn of a turned shape lies in a group of its own that turns it; its name beside that group stays level.
    expect(svg).toMatch(/data-id="aws"[^>]* transform="translate\(0 300\)">\s*<g transform="rotate\(30\)">\s*<g [^>]*><rect x="0" y="0" width="100" height="100" fill="#01a88d"\/><path [^>]*fill="#ffffff"/)
    expect(svg).not.toContain('#ff9900')
  })

  it('stays turned under Rotate right, and Straighten puts it upright', () => {
    resetApp(saved())
    select(['aws'])
    runCommand('arrange.rotateCw')
    expect(node('aws').rotation).toBe(30)
    runCommand('arrange.resetRotation')
    expect(node('aws').rotation).toBe(0)
  })
})

describe('a shape that becomes an AWS icon arrives upright', () => {
  /** A diagram drawn in Classic: Bedrock, a plain shape there, and "LLM inference" of the catalogue beside it. */
  const inClassic = (): ArchDocument => {
    const doc = withBedrock(CLASSIC_THEME)
    doc.nodes.llm = createNode({ id: 'llm', layerId: 'base', concept: 'llm-inference', theme: CLASSIC_THEME, x: 300, z: 300 })
    return doc
  }
  /** The same with both turned by 15 degrees, by the command a person has for it. */
  const turnBoth = () => {
    resetApp(inClassic())
    select(['aws', 'llm'])
    runCommand('arrange.rotateCw')
    expect(node('aws')).toMatchObject({ kind: 'roundedBox', rotation: 15 })
    expect(node('llm').rotation).toBe(15)
    expect(toasts()).toEqual([])
  }
  const pictureThemes = () => shapeThemes().map((theme) => theme.id).filter((id) => id !== CLASSIC_THEME)

  it('by a switch of the shape theme, into every picture theme; the shape of the catalogue beside it keeps its turn', () => {
    expect(pictureThemes().length).toBeGreaterThanOrEqual(7)
    for (const theme of pictureThemes()) {
      turnBoth()
      useDoc.getState().setShapeTheme(theme)
      expect(node('aws'), theme).toMatchObject({ kind: 'art', art: `${theme}/bedrock`, rotation: 0, size: { width: 100, depth: 100, height: 20 } })
      expect(hasOfficialArt(node('aws')), theme).toBe(true)
      expect(hasOfficialArt(node('llm')), theme).toBe(false)
      expect(node('llm').rotation, theme).toBe(15)
    }
  })

  it('and the other AWS concepts of today with it', () => {
    for (const concept of ['codepipeline', 'sagemaker-endpoint']) {
      const doc = inClassic()
      doc.nodes.aws = { ...createNode({ id: 'aws', layerId: 'base', concept, theme: CLASSIC_THEME }), rotation: 45 }
      resetApp(doc)
      useDoc.getState().setShapeTheme('slate')
      expect(hasOfficialArt(node('aws')), concept).toBe(true)
      expect(node('aws').rotation, concept).toBe(0)
    }
  })

  it('Undo gives the turned box of Classic back, and Redo the upright icon', () => {
    turnBoth()
    useDoc.getState().setShapeTheme('tiles')
    expect(node('aws').rotation).toBe(0)
    useDoc.getState().undo()
    expect(node('aws')).toMatchObject({ kind: 'roundedBox', rotation: 15 })
    useDoc.getState().redo()
    expect(node('aws')).toMatchObject({ kind: 'art', art: 'tiles/bedrock', rotation: 0 })
    expect(node('llm').rotation).toBe(15)
  })

  it('by a paste: copied turned in Classic, pasted into a diagram drawn in Icon tiles', () => {
    turnBoth()
    const text = copySelection()!
    resetApp(withBedrock())
    expect(pasteFragment(parseFragment(text)!, text)).toBe(true)
    const pasted = Object.values(useDoc.getState().doc.nodes).filter((shape) => shape.id !== 'aws' && shape.concept !== undefined)
    expect(pasted.map((shape) => [shape.concept, shape.art, shape.rotation]).sort()).toEqual([
      ['bedrock', 'tiles/bedrock', 0],
      ['llm-inference', 'tiles/llm-inference', 15],
    ])
  })

  it('by the operation that sets the shape theme', () => {
    const doc = inClassic()
    doc.nodes.aws = { ...doc.nodes.aws, rotation: 15 }
    doc.nodes.llm = { ...doc.nodes.llm, rotation: 15 }
    const switched = applyOps(doc, [{ op: 'setSettings', shapeTheme: 'tiles' }]).doc
    expect(switched.nodes.aws).toMatchObject({ kind: 'art', art: 'tiles/bedrock', rotation: 0 })
    expect(switched.nodes.llm).toMatchObject({ kind: 'art', art: 'tiles/llm-inference', rotation: 15 })
  })

  it('one that was an AWS icon already keeps the turn it was saved with through the other picture themes, and in Classic', () => {
    const doc = withBedrock()
    doc.nodes.aws = { ...doc.nodes.aws, rotation: 30 }
    resetApp(parseDocument(JSON.parse(serializeDocument(doc))).doc)
    for (const theme of pictureThemes()) {
      useDoc.getState().setShapeTheme(theme)
      expect(node('aws'), theme).toMatchObject({ kind: 'art', art: `${theme}/bedrock`, rotation: 30 })
    }
    useDoc.getState().setShapeTheme(CLASSIC_THEME)
    expect(node('aws')).toMatchObject({ kind: 'roundedBox', rotation: 30 })
    // Out of Classic it becomes an AWS icon anew, and that is upright.
    useDoc.getState().setShapeTheme('tiles')
    expect(node('aws')).toMatchObject({ kind: 'art', art: 'tiles/bedrock', rotation: 0 })
  })
})
