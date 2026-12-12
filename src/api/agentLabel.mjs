/**
 * Who an agent's tools are to the Superglass server (`X-Superglass-Client`): the label the MCP server asks under. By it
 * the server tells an agent's change from a person's: an agent may offer an extension and never add one, and
 * what it changed itself is not told to it as someone else's. The label is a header the caller writes: a rule
 * for the app's own agent and one on the MCP server, not a fence.
 *
 * A plain module, so that the stand-in agent (server/agent/fake-harness.mjs), which Node runs as it stands,
 * reads the same name as the server and the MCP server.
 */
export const AGENT_LABEL = 'mcp'
