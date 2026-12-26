import { describe, expect, it } from 'vitest'
import type { Point } from './flatten'
import { parseArtwork } from './parse'
import { defaultShapeTheme } from './registry'
import { bulkOffMiddle } from './testing/bulk'
import { filesOfSet } from './testing/setFiles'

/**
 * Shapes that stand side by side are held level by their boxes (the snapping and its guides), so a picture whose
 * body is not in the middle of its box looks out of line beside its
 * neighbour. A queue and an AI agent side by side showed it: the robot's
 * antenna took the top of its box and its head stood 12 units low.
 */

/** How far the middle of a body may stand from the middle of its box, in the picture's units. */
const LEVEL = 3

/**
 * Pictures by where their body's middle stands from the middle of their box (units; to the right and down are
 * more), with the part of them that the rule takes for something beside the body.
 */
interface Stands {
  why: string
  x: number
  y: number
  names: string
}

/**
 * The pictures that read whole as they are drawn, and stay so. The rule counts the widest rows and the tallest
 * columns as the body, so it takes a narrower part of the body itself for something beside it; a person reads the
 * part with the rest. Each row says which part (`why`). Every other picture is drawn level: what stands beside its
 * body (an antenna, a tail, a tab) is drawn small enough for the body to be in the middle. The second case holds
 * every row to what is so, so that a picture drawn again is looked at again.
 */
const READS_WHOLE: readonly Stands[] = [
  { why: 'a point to one side', x: -15, y: 0, names: 'agent-handoff alarm api-call chat-message code-push event-message event-stream failed-build file-change incoming-email listener manual-run monitor new-ticket pr-event schedule trigger webhook' },
  { why: 'a point to one side', x: -8, y: 0, names: 'artifact-registry azure-pipelines cicd-system codepipeline github-actions gitlab-ci jenkins monitoring' },
  { why: 'a foot under a screen', x: 0, y: -9, names: 'chatgpt-desktop claude-desktop cloud-session cursor ide kiro-acp kiro-crew kiro-ide kiro-mobile kiro-vscode kiro-web strands-factory vscode-copilot windsurf' },
  { why: 'a tab at one side', x: -11, y: 0, names: 'custom-agent hook kiro-power mcp-server plugin saved-command skill steering strands-labs strands-shell tool-gateway' },
  { why: 'a tab at one side and two more pieces behind', x: -10, y: 0, names: 'skill-registry' },
  { why: 'a head over shoulders', x: 0, y: 18, names: 'developer domain-owner factory-engineer on-call person product-person reviewer user' },
  { why: 'a tab on top of a folder', x: 0, y: 4.5, names: 'azure-devops gitlab source-control' },
  { why: 'a tab on top of a folder', x: 0, y: 5, names: 'github' },
  { why: 'a tab on top of a folder', x: 0, y: 3.5, names: 'repo' },
  { why: 'two small items in line before it', x: 18, y: 0, names: 'work-queue' },
  { why: 'a lobe over a wider foot', x: 1, y: 7, names: 'open-factory-foreman open-factory-worker net-internet grok-bot meta-muse' },
]

/** Where each picture of the default set has its body, by the picture's name. */
function bodies(): Map<string, Point> {
  const found = new Map<string, Point>()
  for (const [name, text] of Object.entries(filesOfSet(defaultShapeTheme()))) {
    const { artwork } = parseArtwork(text)
    if (artwork) found.set(name, bulkOffMiddle(artwork))
  }
  return found
}

describe('the pictures of the default set stand level in their boxes', () => {
  const stands = bodies()
  const said = new Map(READS_WHOLE.flatMap((row) => row.names.split(' ').map((name): [string, Point] => [name, { x: row.x, y: row.y }])))

  it('has the body of every picture within 3 units of the middle of its box, but for those named as reading whole', () => {
    const off = [...stands].filter(([name, at]) => !said.has(name) && (Math.abs(at.x) > LEVEL || Math.abs(at.y) > LEVEL))
    expect(Object.fromEntries(off)).toEqual({})
  })

  it('names as reading whole only pictures that the rule finds off the middle, each where it stands', () => {
    for (const [name, at] of said) expect(Math.max(Math.abs(at.x), Math.abs(at.y)), name).toBeGreaterThan(LEVEL)
    expect(Object.fromEntries([...said].map(([name]) => [name, stands.get(name)]))).toEqual(Object.fromEntries(said))
  })
})
