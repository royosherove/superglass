import { catalogueCommand } from '../../cli/commands/catalogue'
import { STYLE_HERE } from '../../src/api/awsToldAgents'
import { mcpSession } from './mcpSession'

/** The texts that tell an agent of the catalogue, each as it is read, its blanks and line ends one blank each. */
export interface CatalogueTexts {
  /** The tool get_catalogue. */
  tool: string
  /** Its field "group". */
  group: string
  /** The prompt draw_architecture. */
  prompt: string
  /** The help of the command catalogue. */
  help: string
  /** The app's own style guide as the chat's server tells it, line by line. */
  style: string
}

const oneLine = (text: string): string => text.replace(/\s+/g, ' ')

/** Reads them all: the MCP server's by the SDK's own client, with no tool called. */
export async function catalogueTexts(): Promise<CatalogueTexts> {
  const { client, close } = await mcpSession('catalogue-texts-')
  try {
    const tool = (await client.listTools()).tools.find((one) => one.name === 'get_catalogue')
    const group = tool?.inputSchema.properties?.group as { description?: string } | undefined
    const { messages } = await client.getPrompt({ name: 'draw_architecture', arguments: { description: 'A shop' } })
    const [{ content }] = messages
    return {
      tool: oneLine(tool?.description ?? ''),
      group: oneLine(group?.description ?? ''),
      prompt: oneLine(content.type === 'text' ? content.text : ''),
      help: oneLine(catalogueCommand.help),
      style: STYLE_HERE,
    }
  } finally {
    await close()
  }
}
