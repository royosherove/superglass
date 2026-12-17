/**
 * What the empty chat offers to ask. Apart from the panel's other words, so that a browser case reads the
 * sentences from where they stand: this file imports nothing.
 */

/** Things to ask when the chat is empty and the diagram has a shape. Choosing one puts it in the message box. */
export const SUGGESTIONS = [
  'Explain this diagram',
  'Add a review agent between the pull request and the pipeline',
  'Show only the people and what they talk to',
  'Make every database a cylinder and colour the agents by how often they run',
  'Draw what happens inside the orchestrator',
]

/** Things to ask when the chat is empty and so is the diagram: each asks for a first drawing. */
export const EMPTY_DIAGRAM_SUGGESTIONS = [
  'Draw a chatbot that answers customers from our documents',
  'Draw how a pull request gets from a developer to production',
  'Draw a help desk with a customer, an AI agent and a person who approves',
  'Draw an agent with its tools, its memory and the model it calls',
  'Ask me what I am building, then draw it',
]
