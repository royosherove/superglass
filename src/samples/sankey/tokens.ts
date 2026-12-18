import type { ArchDocument } from '../../model/types'
import { orbitPose, startDiagram } from '../builder'
import { explain } from '../explain'
import type { Explained } from '../explain'
import { background, layerTint } from '../palette'
import { withSankeyOf } from './kit'

/**
 * "The tokens of an agent run, on three layers": a Sankey whose columns stand on layers of their own. The
 * steps of a run stand on the highest layer, the kinds of token that each step uses a layer below, and the
 * two models that are sent them on the lowest: a band falls from one layer to the next. Every kind of token
 * passes on what it takes in.
 */

/** One run in rows of from, to and amount: a table made up for this example. */
export const TOKENS_TABLE = `From, To, Amount
Plan, Input, 4000 tokens
Plan, Output, 500 tokens
Search, Input, 9000 tokens
Search, Cached, 12000 tokens
Search, Output, 1500 tokens
Edit, Input, 6000 tokens
Edit, Cached, 30000 tokens
Edit, Output, 5000 tokens
Test, Input, 5000 tokens
Test, Cached, 40000 tokens
Test, Output, 2000 tokens
Input, Large, 15000 tokens
Input, Small, 9000 tokens
Cached, Large, 70000 tokens
Cached, Small, 12000 tokens
Output, Large, 7000 tokens
Output, Small, 2000 tokens`

/** The kinds of token stand a layer below the steps, and the models a layer below the kinds. */
const ON_LAYERS = { input: 'kinds', cached: 'kinds', output: 'kinds', large: 'models', small: 'models' } as const

/** What the saved view looks at: a little south of the middle of the plan, below the middle layer, so the tab of the lowest layer stands clear of the bars of the stage. */
const LOOKS_AT = [0, 150, 40] as const

const EXPLAINED: readonly Explained[] = [
  { shapes: ['cached'], says: ['Input that the model has read before in this run and is sent again. Each step sends the whole run so far, so the later a step comes, the more of its tokens are of this kind.'] },
  { shapes: ['large', 'small'], as: 'models', says: ['The two models of the run, on the lowest layer. The large one is sent most of the tokens; the small one does the short jobs.'] },
]

/** One run of an agent: which step uses how many tokens of which kind, and which model is sent them. */
export function agentRunTokens(theme?: string): ArchDocument {
  const d = startDiagram('The tokens of an agent run, on three layers', { background: background('blueprint'), shapeTheme: theme })
  // The first layer laid is the lowest.
  d.layer('models', { name: 'The models', color: layerTint('violet') })
  d.layer('kinds', { name: 'The kinds of token', color: layerTint('green') })
  d.layer('steps', { name: 'The steps of the run', color: layerTint('blue') })
  // From the south and a little from the west, well above: the flow runs from the highest layer on the left down to the lowest on the right.
  d.view('overview', 'Overview', orbitPose(LOOKS_AT, -20, 40, 1850))
  return explain(withSankeyOf(d.build(), { table: TOKENS_TABLE, layer: 'steps', middle: [0, 0], onLayers: ON_LAYERS }), EXPLAINED)
}
