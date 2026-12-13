/**
 * What the app says of a shape that is a named product, beside the shape's hint: what the product is, in two
 * sentences that say only what its maker's own page says, and the address of that page. By the id of the shape.
 * The page of the shape's pack prints both (src/api/packPage.ts); nothing in the app opens the address, and no
 * file of a pack can say one. One more product joins by one row.
 */
export interface ProductFacts {
  /** What the product is, in two sentences. */
  is: string
  /** The address of its maker's own page. */
  page: string
}

const PRODUCTS: Readonly<Record<string, ProductFacts>> = {
  openclaw: {
    is: 'OpenClaw is an open-source AI assistant that runs on your own computer, where it can open your files, drive your browser and run your tools. You message it from WhatsApp, Telegram, Slack, Discord and other chat apps.',
    page: 'https://openclaw.ai/',
  },
  nemoclaw: {
    is: 'NVIDIA NemoClaw is an open-source stack that runs an agent such as OpenClaw or Hermes inside an NVIDIA OpenShell sandbox. It adds guided setup, managed inference and rules for what the agent may reach.',
    page: 'https://www.nvidia.com/en-us/ai/nemoclaw/',
  },
  nanoclaw: {
    is: 'NanoClaw is a small open-source assistant that you run on your own machine; each agent runs in its own container, on the harness you choose. You talk to it from Slack, WhatsApp, Telegram, Discord and more, and its scheduled jobs message you back.',
    page: 'https://github.com/nanocoai/nanoclaw',
  },
  'hermes-agent': {
    is: 'Hermes Agent is an open-source agent by Nous Research that runs on your own server or computer, or on a cloud machine, and is reached from Telegram, Discord, Slack, WhatsApp, Signal, email or a terminal. It keeps a memory across sessions, writes skills from what it has done and runs tasks on a schedule.',
    page: 'https://github.com/NousResearch/hermes-agent',
  },
  instinct: {
    is: 'Instinct is a personal assistant that you text or call; it connects to your email, calendar and apps and uses a phone and a computer as you would. It lets you know if your flight is delayed and checks with you before it buys.',
    page: 'https://instinct.com/',
  },
}

/** The ids of the shapes that are named products with a maker's page. */
export const productIds = (): string[] => Object.keys(PRODUCTS)

/** What the app says of the product that a shape is, by the shape's id; undefined for any other shape. */
export function productFacts(shapeId: string): ProductFacts | undefined {
  return Object.hasOwn(PRODUCTS, shapeId) ? PRODUCTS[shapeId] : undefined
}
