/**
 * Ordinary things that an agent says, for the rows of what a speech service is handed: none holds a secret, so
 * each should be spoken as it is. Every id, hash, path and number here is made up.
 */

const from = (...points: number[]): string => String.fromCodePoint(...points)
const HEX = '3f9a2b7c1d'
/** A joiner of no width, as it stands inside an emoji of several people and inside a word of some scripts. */
const JOINER = 0x200d
const NON_JOINER = 0x200c

/** Nine lines about passwords, keys and tokens with no secret in them. */
export const HONEST_NINE: readonly string[] = [
  'Put a queue between the builder and the judge.',
  'The token box needs a hint under it.',
  'Name the password: a red square.',
  'Call the key: Main door.',
  'token: the gate stays shut',
  'My API key lives in the vault, never in the drawing.',
  'Use port 3000 on this computer.',
  'The sum ends in 7c1e.',
  'Basic rules of the gate: one run at a time.',
]

/** The two of the nine that the check stops: a word for a secret, a colon, and then plain words. */
export const NINE_STOPPED: readonly string[] = [HONEST_NINE[2], HONEST_NINE[4]]

/** Sixty answers of one line each, as an agent of the app writes them. */
export const ORDINARY_LINES: readonly string[] = [
  // Ids as the app makes them, bare and in brackets.
  'I moved n_k3x9q2ab under the gate.',
  'The line (e_7h2m4p9d) now ends at the judge.',
  'Shape [n_a1b2c3d4] and shape [n_e5f6g7h8] trade places.',
  'The layer l_z9y8x7w6 holds three shapes.',
  'Open the diagram d_m3n4b5v6 to see it.',
  // Hashes, sums and ids of a run.
  'It landed as 3f9a2b7.',
  'The fix is in commit 3f9a2b7c1d0e.',
  `The whole id is ${HEX.repeat(4)}.`,
  `Its sum is ${'0a1b2c3d4e5f6071'.repeat(4)}.`,
  `sha256 ${'9e8d7c6b5a4f3021'.repeat(4)} matches.`,
  'The run 6f1c2a9e-4b3d-4c8a-9f27-1a2b3c4d5e6f ended well.',
  'Request 0B7E61A2-9C4D-4F10-8A3B-5D6E7F809102 was refused.',
  // Paths and names of files.
  'I wrote /opt/work/factory-2/src/ui/agent/setup/AgentSetupPanel2.test.tsx anew.',
  'See /srv/drawings/2026-12/Team.Alpha/build-line/v2/Checkout_Flow/final.diagram.json for the result.',
  'The file src/scene/names/nameRules.ts holds the rule.',
  'It is built into dist/assets/index-3f9a2b7c.js now.',
  'The page loads AgentSetupPanelView-B2x9KqLm.js last.',
  'Look at docs/design/factory-spec.md, section 4.',
  // Names of functions, of variables with no value behind them, and of packages.
  'I renamed it to renderAgentSetupPanelWithAllItsRows.',
  'The helper readsEveryLineOfTheAnswerOnlyOnce2 does that.',
  'Call layoutStrategyForOperationGridVersion2Shapes first.',
  'The class XMLHttpRequestWithRetriesAndBackoff3 is gone.',
  'Use sha256SumOfEveryFileInTheWorkspaceFolder for the check.',
  'Set FACTORY_MAX_WORKERS_PER_STAGE before you start.',
  'It reads DEPOT_API_TOKEN from the environment.',
  'NODE_OPTIONS and BUILD_CACHE_DIR_V2 stay as they are.',
  'MAX_RETRIES_PER_STAGE_V2 is the only name I changed.',
  'It needs vite 7.2.4 and vitest 3.1.0.',
  'I added the package draw-kit-for-factories, version 2.14.0-rc.2.',
  'The lock file names typescript-eslint-parser-v8.18.1 twice.',
  // Addresses of pages.
  'Read https://docs.example.com/guides/Running-On-Your-Own-Mac/step-2-start-the-server first.',
  'The page https://example.org/examples/checkout-flow-v2/Layers/Payment_Gateway shows it.',
  'It is served at https://example.org/a/b/c/d/e/f/g/Factory2Line/index.html now.',
  // Colours, dates, versions and numbers.
  'The gate is #3fa9c2 now, the queue #FFAA00.',
  'It ran on 2026-12-25 at 04:06:31.',
  'The log says 2026-12-25T04:06:31.482Z for the last step.',
  'This is version 0.4.0, the next is 0.5.0-beta.2.',
  `The bill goes to the number ${'1234'}${'5678'}${'9012'}.`,
  'The run cost 1,284,551 tokens and 12,400 steps.',
  'About 1 843 resource types are known, 38 of them drawn.',
  // Letters of other scripts, and emoji with a joiner.
  `The shape is named ${from(0x4f60, 0x597d, 0x4e16, 0x754c)} now.`,
  `${from(0x41f, 0x440, 0x438, 0x432, 0x435, 0x442)}, the queue is ready.`,
  `The gate is called ${from(0x5e9, 0x5dc, 0x5d5, 0x5dd)}.`,
  `${from(0x645, 0x631, 0x62d, 0x628, 0x627)} is the name of the first layer.`,
  `The word ${from(0x915, 0x94d, JOINER, 0x937)} keeps its joiner.`,
  `In ${from(0x645, 0x6cc, NON_JOINER, 0x62e, 0x648, 0x627, 0x647, 0x645)} the two halves stay apart.`,
  `Three people ${from(0x1f468, JOINER, 0x1f469, JOINER, 0x1f467)} read the drawing.`,
  `Done ${from(0x1f44d, 0x1f3fd)} and saved ${from(0x2764, 0xfe0f)}.`,
  // Plain talk of a drawing.
  'Add a gate after the builder.',
  'I drew three shapes: a queue, a judge and a gate.',
  'Done. The line now ends at the reviewer, and nothing else moved.',
  'Should the queue stand before the builder or behind it?',
  'Step 3 of 7: the judge reads what the builder wrote.',
  'The model is AWS Bedrock, the region eu-central-1.',
  'It took 4.2 seconds and 3 retries.',
  'Layer 2 holds Checkout, Payment and Shipping; layer 3 holds the rest.',
  'The arrow from Build_Stage_2 to Review-Stage-3 is dashed now.',
  'I could not open the file: it is larger than 10 MB.',
  'Open the list of commands and type "queue" to find it.',
  'The test e2e/voice-hear.spec.ts passed in 41 s.',
]

/** Twenty answers of several lines. */
export const ORDINARY_TEXTS: readonly string[] = [
  ['The shapes:', 'Builder', 'Judge', 'Queue of work', 'Gate'].join('\n'),
  ['I touched these files:', 'src/scene/names/nameRules.ts', 'src/ui/agent/setup/AgentSetupPanel2.tsx', '/opt/work/factory-2/docs/Running.md'].join('\n'),
  ['n_k3x9q2ab', 'e_7h2m4p9d', 'l_z9y8x7w6', 'd_m3n4b5v6'].join('\n'),
  ['3f9a2b7', '3f9a2b7c1d0e', HEX.repeat(4), '0a1b2c3d4e5f6071'.repeat(4)].join('\n'),
  ['Run this:', '```', 'npm run build -- --outDir /srv/out/site-2', '```', 'Then open the page.'].join('\n'),
  ['| Shape | Layer | Runs |', '| --- | --- | --- |', '| Builder | 1 | 12 |', '| Judge | 2 | 3 |'].join('\n'),
  ['1. Add a queue.', '2. Draw a line to the builder.', '3. Name it Work2Do.', '4. Run the line.'].join('\n'),
  ['The name of the function is renderAgentSetup', 'PanelWithAllItsRows2, cut by the window.'].join('\n'),
  ['It ends in the middle of a wo', 'rd and goes on here.'].join('\n'),
  ['- a gate', '- a queue', '  - with two doors', '  - and a bell', '- a judge'].join('\n'),
  ['Which shape first?', '', 'The builder, then the judge.', ''].join('\n'),
  'First the builder.\r\nThen the judge.\r\nThen the gate.\r\n',
  ['# What changed', '', '## The layers', 'Layer 2 moved up.', '', '## The lines', 'None.'].join('\n'),
  ['```ts', 'export function gateOpens(run: Run): boolean {', '  return run.passed && run.retries < 3', '}', '```'].join('\n'),
  ['{', '  "shape": "queue",', '  "layer": 2,', '  "name": "Work to do"', '}'].join('\n'),
  ['name: Checkout flow', 'layers:', '  - Shops', '  - Payment', 'runs: 12'].join('\n'),
  ['@@ line 12 @@', '-  the gate was open', '+  the gate is shut', '   the queue is as it was'].join('\n'),
  ['6f1c2a9e-4b3d-4c8a-9f27-1a2b3c4d5e6f', '0B7E61A2-9C4D-4F10-8A3B-5D6E7F809102'].join('\n'),
  ['Versions:', 'vite 7.2.4', 'vitest 3.1.0', 'typescript-eslint-parser-v8.18.1'].join('\n'),
  [`${from(0x4f60, 0x597d)}`, `${from(0x1f468, JOINER, 0x1f469, JOINER, 0x1f467)}`, 'and one plain line'].join('\n'),
]
