import type { ProductClass } from './sharedWords'

/**
 * The real products that the examples drawn with the pack "Abstract bindings" name, each by its own name as
 * checked on 10 December 2026. A row says which slot the product fills, in which way of filling the slots, its
 * kind of stack and, where the Library has a shape by the very name of the product or for the part of it that
 * fills the slot, that shape. Nothing else is said of a product, and no example names a product that is not a row
 * here.
 *
 * A way need not fill every slot: a slot with no row in a way keeps the product of the way before it. One
 * product may fill two slots of a way, and then has two rows. A service of AWS is named as the Library names it.
 */

/**
 * A way to fill the slots: a phase of an example, and its row of products. The whole factory is filled as
 * services, then from one cloud, then with software that a team runs on its own machines; the one station as
 * services, then on a laptop.
 */
export type Way = 'picked' | 'cloud' | 'own' | 'laptop'

export interface Product {
  /** The key of the slot that it fills. */
  slot: string
  way: Way
  name: string
  class: ProductClass
  /**
   * The id of the shape of the Library whose name is the name of the product, to the letter. Where the Library has
   * none and has shapes for the parts of the product, each named by the name of the product and a word after it:
   * the part that fills the slot. A product with none stands on a plain name plate.
   */
  shape?: string
}

export const PRODUCTS: readonly Product[] = [
  { slot: 'tracker', way: 'picked', name: 'GitHub Issues', class: 'developer-platform', shape: 'github-issues' },
  { slot: 'spec_store', way: 'picked', name: 'Notion', class: 'specialist', shape: 'notion' },
  { slot: 'sandbox', way: 'picked', name: 'E2B', class: 'specialist', shape: 'e2b' },
  { slot: 'agent', way: 'picked', name: 'Claude Code', class: 'specialist', shape: 'claude-code' },
  { slot: 'gateway', way: 'picked', name: 'OpenRouter', class: 'specialist', shape: 'openrouter' },
  { slot: 'model', way: 'picked', name: 'Claude Platform', class: 'specialist', shape: 'claude-platform' },
  { slot: 'ci', way: 'picked', name: 'GitHub Actions', class: 'developer-platform', shape: 'github-actions' },
  { slot: 'code_host', way: 'picked', name: 'GitHub', class: 'developer-platform', shape: 'github' },
  { slot: 'deployer', way: 'picked', name: 'Octopus Deploy', class: 'specialist', shape: 'octopus-deploy' },
  { slot: 'monitoring', way: 'picked', name: 'Datadog', class: 'specialist', shape: 'datadog' },
  { slot: 'spec_store', way: 'cloud', name: 'Kiro', class: 'hyperscaler', shape: 'kiro-ide' },
  { slot: 'sandbox', way: 'cloud', name: 'AWS Lambda MicroVMs', class: 'hyperscaler' },
  { slot: 'agent', way: 'cloud', name: 'Kiro', class: 'hyperscaler', shape: 'kiro-cli' },
  { slot: 'model', way: 'cloud', name: 'AWS Bedrock', class: 'hyperscaler', shape: 'bedrock' },
  { slot: 'ci', way: 'cloud', name: 'AWS CodeBuild', class: 'hyperscaler', shape: 'aws-codebuild' },
  { slot: 'code_host', way: 'cloud', name: 'AWS CodeCommit', class: 'hyperscaler', shape: 'aws-codecommit' },
  { slot: 'deployer', way: 'cloud', name: 'AWS CodeDeploy', class: 'hyperscaler', shape: 'aws-codedeploy' },
  { slot: 'monitoring', way: 'cloud', name: 'AWS CloudWatch', class: 'hyperscaler', shape: 'aws-cloudwatch' },
  { slot: 'tracker', way: 'own', name: 'Plane', class: 'open-source' },
  { slot: 'spec_store', way: 'own', name: 'GitHub Spec Kit', class: 'open-source' },
  { slot: 'sandbox', way: 'own', name: 'Agent Sandbox', class: 'open-source' },
  { slot: 'agent', way: 'own', name: 'OpenCode', class: 'local', shape: 'opencode' },
  { slot: 'gateway', way: 'own', name: 'LiteLLM', class: 'open-source' },
  { slot: 'model', way: 'own', name: 'vLLM', class: 'open-source' },
  { slot: 'ci', way: 'own', name: 'Dagger', class: 'open-source' },
  { slot: 'code_host', way: 'own', name: 'Forgejo', class: 'open-source' },
  { slot: 'deployer', way: 'own', name: 'Argo CD', class: 'open-source' },
  { slot: 'monitoring', way: 'own', name: 'SigNoz', class: 'open-source' },
  { slot: 'sandbox', way: 'laptop', name: 'Docker Sandboxes', class: 'local', shape: 'docker-sandboxes' },
  { slot: 'agent', way: 'laptop', name: 'OpenCode', class: 'local', shape: 'opencode' },
  { slot: 'model', way: 'laptop', name: 'Ollama', class: 'local', shape: 'ollama' },
]

/** What every row of products says of its names: the day they stood. */
export const NAMES_AS_OF = 'The names are as they stood on 10 December 2026.'
