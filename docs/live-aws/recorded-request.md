# The recorded request: what each of its statements rests on

`recorded-request.json` is made up: no real AWS account wrote it. Account `111122223333`, `eu-west-1`; the
file itself holds only the last four digits beside its spans.

Each statement is marked DOCUMENTED (where, in https://github.com/aws/agent-toolkit-for-aws; `…/query/` is
`skills/core-skills/aws-observability/references/cloudwatch-omni/query/`) or NOT CONFIRMED. None was checked
against a real account.

| Statement of the file | Marked |
|---|---|
| A span says `traceId`, `spanId`, `parentSpanId`, `name`, `kind`, `startTimeUnixNano`, `endTimeUnixNano`, `status.code` | DOCUMENTED `…/query/trace-exploration.md:17-26` |
| The form of the file: OpenTelemetry's JSON, `resourceSpans` | NOT CONFIRMED; what `docs/traces.md` reads |
| `kind` 2 is a server's span, 3 a client's | DOCUMENTED `…/query/agentcore-resources.md:40-42` (3 is `CLIENT`); 2 NOT CONFIRMED |
| A request's first span is the runtime's own, named `AgentCore.Runtime.Invoke` | DOCUMENTED `plugins/aws-agents/skills/agents-debug/SKILL.md:608` |
| That span says `aws.xray.origin` `AWS::BedrockAgentCore::Runtime` | DOCUMENTED `…/query/agentcore-resources.md:34` |
| Its resource says the runtime's ARN in `cloud.resource_id` | NOT CONFIRMED |
| The form of a runtime's ARN, `…:runtime/<name>-<suffix>` | NOT CONFIRMED |
| No span of a client, and one span for a whole WebSocket call | DOCUMENTED `plugins/aws-agents/skills/agents-harden/references/limits.md:32` for the operation; that it is one span NOT CONFIRMED |
| The agent's code writes under `service.name` `support_agent` | DOCUMENTED `…/query/agentcore-resources.md:20` |
| The agent's calls say `aws.local.service` | the name DOCUMENTED `…/query/agentcore-resources.md:154`; on a call span NOT CONFIRMED |
| The agent's call of the API says the API's host in `aws.remote.service`, `server.address` and `url.full`, and `http.response.status_code` | `aws.remote.service` and the status DOCUMENTED `…/query/agentcore-resources.md:31`, `:131`; the other two NOT CONFIRMED |
| The host of an API, `<api id>.execute-api.<region>.amazonaws.com`, and `<api id>-vpce-<id>.…` through an endpoint tied to it | NOT CONFIRMED |
| No span of the API itself (tracing is off on its stage) | NOT CONFIRMED |
| The agent's call of the gateway is one span named `POST /mcp`, whose `aws.remote.service` is the host `<gateway id>.gateway.bedrock-agentcore.<region>.amazonaws.com` | DOCUMENTED `…/query/agentcore-resources.md:31`, `:73-75` |
| The gateway's own span of a tool call says `aws.xray.origin` `AWS::BedrockAgentCore::Gateway`, `gateway.id`, `url.path` `tools/call` and `gen_ai.tool.name` | DOCUMENTED `…/query/agentcore-resources.md:31`, `:39-40`, `:150`, `:153` |
| That span is named `tools/call` and stands under the agent's call of the gateway | NOT CONFIRMED |
| A tool's name is its target's name, three underscores, the tool (`orders___get_order`) | NOT CONFIRMED |
| A failed call has `status.code` 2 and its words in `status.message` | the code DOCUMENTED `…/query/agentcore-resources.md:129`; the message NOT CONFIRMED |
| The runtime's own span of a request fails, in the tool's words, when its agent gives up over a tool that refused | NOT CONFIRMED |
| `superglass.made_up` on every resource, and the key `arch3d` beside `resourceSpans` (the last four digits of the account, the region, the names a connection resolved) | Superglass's own: no AWS source writes them |
