/**
 * What the app says of a shape that is a named product, beside the shape's hint: what the product is, in two
 * sentences that say only what its maker's own page says, and the address of that page. By the id of the shape.
 * The page of the shape's pack prints both (src/api/packPage.ts), and the card of a laid shape says the sentences
 * and links to the address (src/ui/whatIs/ProductSays.tsx); no file of a pack can say one. One more product joins
 * by one row.
 */
export interface ProductFacts {
  /** What the product is, in two sentences. */
  is: string
  /** The address of its maker's own page. */
  page: string
}

/** The words that name the link to a maker's page, wherever the app says the address. */
export const MAKERS_PAGE = "Its maker's page"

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
  'claude-duet': {
    is: 'Claude Duet is an app by Anthropic in which Claude works as a proactive agent: it sends you a brief each morning, picks up tasks before you ask and keeps working while you are away. It uses its own computer in the cloud and is designed to check with you before actions like sending a sensitive message or making a payment.',
    page: 'https://claude.com/product/claude-duet',
  },
  'grok-bot': {
    is: 'Grok Bot is a team of always-on AI teammates that have their own computer and work in your tools as you do. You work with them in Slack or Teams, and they check in when your approval is needed.',
    page: 'https://grok.com/product/bot',
  },
  'meta-muse': {
    is: 'Meta Muse is the personal AI agent that Meta calls Muse: you give it a goal or a task in the Muse app or in WhatsApp, by message or by voice. It runs on its own computer in the cloud, Muse Secure VM, and asks for your approval before it sends an email or makes a purchase.',
    page: 'https://muse.ai/',
  },
  'openai-dots': {
    is: 'OpenAI dots is the always-on agent that OpenAI calls a dot: it has its own cloud computer and works toward your goals in the apps you connect. You reach your dot in ChatGPT or Slack.',
    page: 'https://openai.com/index/introducing-dots/',
  },
}

/** The ids of the shapes that are named products with a maker's page. */
export const productIds = (): string[] => Object.keys(PRODUCTS)

/** What the app says of the product that a shape is, by the shape's id; undefined for any other shape. */
export function productFacts(shapeId: string): ProductFacts | undefined {
  return Object.hasOwn(PRODUCTS, shapeId) ? PRODUCTS[shapeId] : undefined
}
