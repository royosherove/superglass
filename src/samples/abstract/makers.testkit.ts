/**
 * For the tests of the examples drawn with the pack "Abstract bindings": which makers and products a text names,
 * and which words it says that are not said of a product. The abstract side of such an example names none.
 */

/** What may not be said of a product, nor of a row of products: a rank, a price, or who runs it or ran it. */
export const NOT_SAID_OF_A_PRODUCT = ['best', 'leading', 'largest', 'cheapest', 'fastest', 'free', 'recommended', 'buy', 'bought', 'paid', 'hosted for you', 'does not run', 'ran', 'nobody']

/** Those of the `words` that the text says, each as a word or a run of words of its own. */
export const saysOneOf = (text: string, words: readonly string[]): string[] => words.filter((word) => new RegExp(`\\b${word}\\b`, 'i').test(text))

/** Twenty makers and products that a factory is often built with: the pack's own test keeps its shapes clear of the same twenty (model/abstract.test.ts). */
const OFTEN_USED = ['github', 'gitlab', 'bitbucket', 'jira', 'trello', 'zendesk', 'jenkins', 'circleci', 'vercel', 'netlify', 'cloudflare', 'aws', 'azure', 'google', 'kubernetes', 'docker', 'datadog', 'sentry', 'pagerduty', 'terraform']

/** Words that belong to one maker among the products that the examples name, and that the twenty do not hold. */
const OF_ONE_MAKER = ['claude', 'anthropic', 'amazon', 'kiro', 'notion', 'openrouter', 'octopus', 'ollama', 'opencode', 'e2b', 'litellm', 'vllm', 'dagger', 'forgejo', 'argo', 'signoz']

const wordsOf = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word !== '')

/**
 * What the texts name of makers and products: each maker's word that stands as a word of its own, and each of
 * the products' names that stands whole, as a run of words, whatever the case of its letters.
 */
export function makersIn(texts: readonly string[], products: readonly string[]): string[] {
  const said = wordsOf(texts.join(' '))
  const line = ` ${said.join(' ')} `
  return [
    ...[...OFTEN_USED, ...OF_ONE_MAKER].filter((maker) => said.includes(maker)),
    ...products.filter((product) => line.includes(` ${wordsOf(product).join(' ')} `)),
  ]
}
