/**
 * How a factory folder (Open Factory Spec) is drawn, as one table: the shape that stands for each kind of
 * thing, the layer that it stands on, and the short values of its file that it shows as facts. A fact is named
 * by the spec's own keys, typed here: no name of a fact is ever a word of a file.
 */

/** The layers of the drawing, from the top. A layer with no shape is not made. */
export const LAYERS = ['Automations', 'Blueprint', 'Workers', 'Factory'] as const
export type LayerName = (typeof LAYERS)[number]

export type Drawn = 'configuration' | 'start' | 'stage' | 'gate' | 'end' | 'foreman' | 'worker' | 'skill' | 'automation' | 'webhook' | 'runner' | 'scorer' | 'benchmark'

export interface Field {
  /** The shape's id in the catalogue. */
  concept: string
  layer: LayerName
  /**
   * The values of the file that the shape shows, each by its keys from the file's top with dots between them.
   * The fact is named by the keys after `|`, and by all of them where there is no `|`: the last key where that
   * tells the facts of one shape apart.
   */
  facts: readonly string[]
}

/** What a worker and an automation say of the model that does the work. */
const WORKS_WITH = ['model', 'harness.type', 'harness.model', 'harness|reasoningLevel'] as const

export const FIELDS: Record<Drawn, Field> = {
  configuration: {
    concept: 'open-factory-configuration',
    layer: 'Factory',
    facts: ['schemaVersion', 'workerDefaults.model', 'workerDefaults.harness.type', 'workerDefaults.harness.model', 'workerDefaults.harness.reasoningLevel', 'scorerDefaults.model', 'scorerDefaults.runner'],
  },
  start: { concept: 'open-factory-start', layer: 'Blueprint', facts: [] },
  stage: { concept: 'open-factory-stage', layer: 'Blueprint', facts: [] },
  gate: { concept: 'open-factory-gate', layer: 'Blueprint', facts: [] },
  end: { concept: 'open-factory-end', layer: 'Blueprint', facts: [] },
  foreman: { concept: 'open-factory-foreman', layer: 'Workers', facts: ['workerRole', ...WORKS_WITH] },
  worker: { concept: 'open-factory-worker', layer: 'Workers', facts: ['workerRole', ...WORKS_WITH] },
  skill: { concept: 'skill', layer: 'Workers', facts: [] },
  automation: { concept: 'open-factory-automation', layer: 'Automations', facts: ['enabled', ...WORKS_WITH] },
  webhook: { concept: 'open-factory-webhook', layer: 'Automations', facts: ['authMode', 'signatureScheme', 'secretName', 'deliveryIdHeader', 'enabled'] },
  runner: {
    concept: 'open-factory-runner',
    layer: 'Factory',
    facts: ['platform|os', 'platform|arch', 'platform.linux|dockerImage', 'platform.linux|registryCredentialSecretName', 'platform|mac.version', 'instanceShape|vcpus', 'instanceShape|memoryGb', 'capabilities|computerUse'],
  },
  scorer: { concept: 'open-factory-scorer', layer: 'Factory', facts: ['scopeMode', 'passingScore', 'samplingRate', 'model', 'runner'] },
  benchmark: { concept: 'open-factory-benchmark', layer: 'Factory', facts: ['scopeMode'] },
}

/** A fact of a shape: its name, and the keys that lead to its value from the file's top. */
export interface Fact {
  name: string
  keys: string[]
}

export const factOf = (written: string): Fact => ({ name: written.slice(written.indexOf('|') + 1), keys: written.replace('|', '.').split('.') })

/** The one fact that no key of the spec holds: how many stages stand inside a stage. */
export const STAGES_INSIDE = 'stages inside'

/** The name that a transition gives to the end of a blueprint. */
export const END = 'end'

/** The keys by which a file names what its lines lead to: workers, stages and a runner. */
export const LEADS_TO = {
  /** The runner of the factory's workers, of a worker and of an automation. */
  runner: 'runner',
  /** What an automation starts. */
  starts: { worker: 'worker', stage: 'stage' },
  /** What a scorer and a benchmark judge: one name, or a list of names. */
  judges: { workers: ['worker', 'workers'], stages: ['stage', 'stages'] },
} as const

/**
 * How the app arranges the drawing: a blueprint reads from left to right, and with this room between
 * neighbours no line of the busiest made-up folder runs through a shape or along another line.
 */
export const LAYOUT = { direction: 'right', spacing: { rank: 140, node: 100 } } as const

/** What stays in the folder and is not drawn, counted by its kind. */
export type Stays = Record<'prompts' | 'rubrics' | 'conditions' | 'inputsAndOutputs' | 'descriptions' | 'setupCommands' | 'skills', number>

/** The keys of a stage, of a gate and of a benchmark's task whose value is a stranger's sentence: each stays in the folder, counted as its kind. */
export const SENTENCES: ReadonlyArray<readonly [key: string, kind: keyof Stays]> = [
  ['prompt', 'prompts'],
  ['when', 'conditions'],
  ['inputs', 'inputsAndOutputs'],
  ['outputs', 'inputsAndOutputs'],
  ['description', 'descriptions'],
]
