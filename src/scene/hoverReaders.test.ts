import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * What the canvas draws of the shape or connector under the pointer it asks of the readers in
 * store/canvasToolsHidden.ts: they know what the person points at and what a film laid. These files read what the
 * person points at themselves, each for the reason beside it. A film shows nothing of what they do with it. A new
 * file that marks what is under the pointer asks those readers, and is not a row here.
 */
const READ_IT_THEMSELVES: Record<string, string> = {
  'decisions/DecisionMarks.tsx': 'lets the shape go when the pointer leaves its mark',
  'edges/halfShownPointer.ts': 'whether a press may take a half shown connector',
  'factory/ConnectorTags.tsx': 'which tag of a run has the first place',
  'factory/RunDriver.tsx': 'asks for a frame of a run',
  'factory/StationBadges.tsx': 'which station keeps its line of a run',
  'factory/WaitSigns.tsx': 'the card of a sign of a run, which no capture draws',
  'factory/waitRules.ts': 'the rule of that card',
  'inside/EndMarks.tsx': 'which end inside a shape is in hand',
  'interaction/controller.ts': 'writes it, and works by it',
  'interaction/view/dotsHeldBack.ts': 'when the dots to connect from come and go for the person',
  'interaction/view/useStageCursor.ts': 'the cursor of the person',
  'layerDive.ts': 'which layers a gesture works on',
  'miniature/Miniature.tsx': 'when a model may come over the shape',
  'names/ShapeNames.tsx': 'which name comes forward, never in a capture',
  'overlay/menuTarget.ts': 'what a menu opens on',
  'sankey/SankeyBandsView.tsx': 'which bands light up, never in a capture',
  'sankey/SankeyLabels.tsx': 'which bar shows a name that does not fit',
  'stage/rig/aim.ts': 'where the camera goes',
  'stage/rig/dive.ts': 'when the camera works out its layers anew',
}

const HERE = fileURLToPath(new URL('.', import.meta.url))
/** The sources under this folder, by their path from it. */
const sources = readdirSync(HERE, { recursive: true, encoding: 'utf8' })
  .map((path) => path.replaceAll('\\', '/'))
  .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path) && !path.includes('testing/') && !path.includes('.testkit.'))
/** A source without its comments: a comment may name the fields. */
const code = (path: string): string => readFileSync(`${HERE}${path}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')
const readsIt = (path: string): boolean => /\bhovered(?:Node|Edge)Id\b/.test(code(path))

describe('who reads what is under the pointer', () => {
  it('is the readers of what is drawn, and beside them only the files listed here', () => {
    expect(sources.length).toBeGreaterThan(300)
    expect(sources.filter(readsIt).sort()).toEqual(Object.keys(READ_IT_THEMSELVES).sort())
  })

  it('says for each of them why', () => {
    expect(Object.values(READ_IT_THEMSELVES).filter((why) => why.length < 12)).toEqual([])
  })
})
