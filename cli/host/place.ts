import { existsSync } from 'node:fs'
import path from 'node:path'
import { variableValue } from '../../src/api/variables.mjs'
import { TECH } from '../../src/name.mjs'
import { expandHome } from '../where'

/**
 * Where `superglass start` keeps diagrams: one fixed folder, whichever folder the command was run in.
 *
 * `serve` keeps `./diagrams` of the folder it was run in, so two starts from two folders are two empty
 * workspaces. A person who is no operator should meet their diagrams again, so `start` has one place.
 */

/** The folder in a person's home under each word that it was ever written with, today's first. */
const homeFolders = (home: string): string[] => TECH.homeFolder.read.map((folder) => path.join(home, folder))

/**
 * The folder in a person's home: the first of its spellings that is there, today's first, so that a folder
 * made under an earlier word is the workspace as before; else the one that is written today, which is not
 * there yet. The MCP server falls back to the same one (mcp/backend.ts).
 */
export function homeWorkspace(home: string, isThere: (folder: string) => boolean = existsSync): string {
  return homeFolders(home).find(isThere) ?? path.join(home, TECH.homeFolder.written)
}

/** The folders in a person's home under the other spellings that are there: `homeWorkspace` passes them over, and nothing moves them. */
export function otherHomes(home: string, isThere: (folder: string) => boolean = existsSync): string[] {
  const used = homeWorkspace(home, isThere)
  return homeFolders(home).filter((folder) => folder !== used && isThere(folder))
}

interface Asked {
  /** `--dir`, as written. */
  dir?: string
  env: NodeJS.ProcessEnv
  cwd: string
  home: string
}

/** The workspace `start` serves: `--dir`, else `SUPERGLASS_DIR`, else the folder in the person's home. Always a whole path. */
export function startWorkspace(asked: Asked): string {
  const chosen = asked.dir ?? variableValue(asked.env, 'DIR')
  return chosen ? path.resolve(asked.cwd, expandHome(chosen, asked.home)) : homeWorkspace(asked.home)
}

/** The folder `serve` would use in the folder a command was run in: where a person's diagrams of today may be. */
export function ownFolder(cwd: string): string {
  return path.join(cwd, 'diagrams')
}
