import { cfnTypes } from '../../model/cfn'
import { soughtBy } from '../../model/cfnFind'
import type { SoughtType } from '../../model/cfnFind'
import { conceptById } from '../../model/defaults'
import type { ConceptSpec } from '../../model/defaults'
import { splitDefs } from '../meta'
import type { CommandDef } from '../meta'
import { registerCommands } from '../registry'
import type { Command } from '../registry'
import { insertConcept } from './insert'

/**
 * The commands that add AWS CloudFormation's resource types, one a type ("AWS::Lambda::Function"). There are
 * some 1,800, so they are made when the list of commands is first seen, in one registration, and they are
 * hidden: no list shows them by itself and no rule of the list's order reads one. The list of commands lays the
 * few that what was typed finds behind its own rows (../palette/cfnTypeRows.ts).
 */

/** A type's command as the list shows it, with what the list first seeks the type by. */
export interface CfnTypeCommand extends SoughtType {
  command: Command
}

/** A type's command: a concept's command that also goes by AWS's own name of the type, typed or pasted whole. */
function insertCfnType(concept: ConceptSpec): CommandDef {
  const base = insertConcept(concept)
  return { ...base, meta: { ...base.meta, names: [concept.id] } }
}

let laid: readonly CfnTypeCommand[] | undefined

/** Makes and registers the types' commands, the first time it is called. */
export function layCfnTypeCommands(): void {
  if (laid) return
  const concepts = cfnTypes().flatMap(({ type }) => conceptById(type) ?? [])
  const commands = splitDefs(concepts.map(insertCfnType))
  laid = commands.map((command, at) => ({ command, ...soughtBy(concepts[at].id, command.title) }))
  registerCommands(commands.map((command) => ({ ...command, hidden: true })))
}

/** The types' commands in the order of the list of types; none before they are laid. */
export function cfnTypeCommands(): readonly CfnTypeCommand[] {
  return laid ?? []
}
