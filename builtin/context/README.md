# Context

What an agent knows and remembers: memory, a knowledge base, specs and notes in files, and the files that agents share.

**When to use it.** When you want to show what an agent knows as it starts and what it remembers afterwards: its memory, the facts it looks up and the files it
reads.

**How the shapes go together.** A shared filesystem is a zone that holds folders. A memory index is the small part of memory that every session loads, and it
points at the long-term memory behind it. Short-term memory lasts for one session or one task.

- Pack `context`: 11 shapes, all in the category Context (`superglass catalogue --group Context`).
- In the app: the Library, under Context.
- From a terminal: `superglass catalogue --pack context` prints this page.
- By id: `superglass add-shape <diagram> --concept short-term-memory`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "short-term-memory" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same category: [Strands](../strands/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Short-term memory** (`short-term-memory`): Context that lasts for one session or task.
  - Outline: cylinder. Also found in the app by: scratchpad working.
- **Long-term memory** (`long-term-memory`): What the factory remembers across sessions.
  - Outline: cylinder. Also found in the app by: persistent knowledge history.
- **RAG DB** (`rag-db`): A vector store or knowledge base searched for relevant context.
  - Outline: cylinder. Also found in the app by: retrieval search.
- **AWS context** (`aws-context`): Live facts about your AWS accounts and resources.
  - Outline: cloud. Also found in the app by: amazon account.
- **File-based context** (`file-context`): Rules, specs and notes kept in files, such as AGENTS.md or skills.
  - Outline: sticky note. Label: File context. Also found in the app by: docs markdown instructions.
- **Spec** (`spec`): The written intent the factory builds from.
  - Outline: sticky note. Also found in the app by: requirements prd design plan.
- **Notion** (`notion`): Specs and notes kept in Notion.
  - Outline: box.
- **Memory index** (`memory-index`): The small top layer of memory loaded into every session, pointing at the rest.
  - Outline: sticky note. Also found in the app by: pointer contents.
- **Context graph** (`context-graph`): The organisation's code, services, owners and documents as a graph that grounds an agent before it acts.
  - Outline: cylinder. Also found in the app by: knowledge catalog ownership map.
- **Shared filesystem** (`shared-filesystem`): One file tree in the cloud that every agent and computer opens as if it were a local disk.
  - Outline: zone, which holds other shapes. Also found in the app by: fs nfs drive volume.
- **Folder** (`folder`): A directory in the shared filesystem: definitions, extensions, uploads, hand-off folders.
  - Outline: box. Also found in the app by: dir path.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
