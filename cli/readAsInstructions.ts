/**
 * The Markdown files that agent programs read by themselves as their instructions, in small letters, each under
 * the program whose own page says so. A Markdown export holds the words of whoever drew the diagram, so it is
 * not written under such a name where a program chose the name. A program can be set to read other files as
 * well: those are not here.
 */
export const READ_AS_INSTRUCTIONS: readonly string[] = [
  // Claude Code: https://code.claude.com/docs/en/memory
  'claude.md',
  'claude.local.md',
  // Codex, which reads the second before the first in each folder: https://developers.openai.com/codex/guides/agents-md
  'agents.md',
  'agents.override.md',
  // Zed, among its project instruction files: https://zed.dev/docs/ai/instructions
  'agent.md',
  // Gemini CLI: https://google-gemini.github.io/gemini-cli/docs/cli/gemini-md.html
  'gemini.md',
  // Qwen Code: https://qwenlm.github.io/qwen-code-docs/en/users/features/memory/
  'qwen.md',
  // Crush: https://github.com/charmbracelet/crush/releases/tag/v0.77.0
  'crush.md',
  // Warp: https://docs.warp.dev/agents/capabilities/rules/
  'warp.md',
  // Replit Agent: https://docs.replit.com/features/project-setup/replit-dot-md
  'replit.md',
  // A skill of Claude Code and of the Claude Agent SDK: https://code.claude.com/docs/en/agent-sdk/skills
  'skill.md',
  // GitHub Copilot: https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/add-custom-instructions/add-repository-instructions
  'copilot-instructions.md',
]

/** Whether a file's name is one that agent programs read as their instructions, whatever its capitals. */
export function isReadAsInstructions(fileName: string): boolean {
  return READ_AS_INSTRUCTIONS.includes(fileName.toLowerCase())
}
