import path from 'node:path'

/**
 * A server's file of agents for a test of "Draw from a file": EVERY agent it offers is the stand-in
 * (fake-harness.mjs), under each id the server would otherwise fill with a program of this machine. So a test
 * that lists the agents, or names none, starts no program but the stand-in and asks no model.
 */
const FAKE = path.join(import.meta.dirname, '..', 'fake-harness.mjs')

const standIn = (id: string, name: string) => ({ id, name, program: process.execPath, args: [FAKE, '--system', '{systemPrompt}', '--session-id', '{session}'], stdin: 'prompt', output: 'claude-stream-json' })

/** The stand-in told its prompt as ONE argument of the program, as the harnesses that take no standard input are. */
const AS_ONE_ARGUMENT = { id: 'fake-text', name: 'Fake text agent', program: process.execPath, args: [FAKE, '--text', '{prompt}'], output: 'text' }

export const STAND_INS_ALONE = {
  default: 'fake',
  limits: { turnSeconds: 20, maxRunning: 4, messageChars: 2000, outputBytes: 400_000 },
  harnesses: [standIn('fake', 'Fake agent'), standIn('claude', 'Claude Code'), standIn('kiro', 'Kiro CLI'), standIn('codex', 'Codex CLI'), standIn('gemini', 'Gemini CLI'), AS_ONE_ARGUMENT],
}
