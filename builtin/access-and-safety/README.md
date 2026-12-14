# Access and safety

What keeps agents in bounds: an identity, access rules, secrets, a network exit, an audit log, a budget, a kill switch.

**When to use it.** When you want to show what makes an agent safe to run: what it may reach, what it may spend, where its actions are recorded and how a person
stops it.

**How the shapes go together.** Put a budget inside a zone: it limits what everything in that zone may spend. Calls to the network leave through the egress
gateway, and the credential vault adds its secrets to them on the way out. For a sandbox, see Tools.

- Pack `access-and-safety`: 8 shapes, all in the category Access and safety (`superglass catalogue --group "Access and safety"`).
- In the app: the Library, under Access and safety.
- From a terminal: `superglass catalogue --pack access-and-safety` prints this page.
- By id: `superglass add-shape <diagram> --concept access-policy`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "access-policy" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- Packs with shapes of the same category: [Azure services](../azure/README.md), [Cloudflare services](../cloudflare/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Access policy** (`access-policy`): Who, or which agent, may read or write which folders and call which tools.
  - Outline: hexagon. Ends as allowed or denied when a diagram runs. Also found in the app by: permissions iam acl rbac authz rules.
- **Identity** (`identity`): Who an agent is to the tools and services it calls, and who it acts for.
  - Outline: rounded box. Takes no part when a diagram runs. Also found in the app by: oauth login.
- **Secrets** (`secret`): Keys and passwords kept as files in the tree.
  - Outline: sticky note. Also found in the app by: credentials tokens env.
- **Credential vault** (`credential-vault`): Holds secrets outside the sandbox and adds them to outgoing calls.
  - Outline: cylinder. Also found in the app by: kms.
- **Egress gateway** (`egress-gateway`): The only way out of a sandbox to the network: everything is refused unless allowed.
  - Outline: hexagon. Ends as allowed or denied when a diagram runs. Also found in the app by: firewall allowlist outbound.
- **Audit log** (`audit-log`): The record of who did what, and on whose authority.
  - Outline: box. Also found in the app by: trail history compliance.
- **Budget** (`budget`): A limit on what everything in its zone may spend.
  - Outline: box. Takes no part when a diagram runs. Also found in the app by: cost tokens money.
- **Kill switch** (`kill-switch`): A way for a person to stop an agent, a branch or the whole line at once.
  - Outline: hexagon. Takes no part when a diagram runs. Also found in the app by: halt abort emergency pause off.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
