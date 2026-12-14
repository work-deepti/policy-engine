# Policy Engine

Answers policy questions about a person on a date, such as how many days of
leave, how much notice, or whether they may claim extra hours, and says **why**:
every answer carries the rule, its version, its dates and a reason in plain
words. Rules are dated data with owners and their own tests; the engine won't
start if a test fails, and callers fail closed without an answer.

Built for One App (demo tenant MSIL, synthetic data) and cut from its repo on
14 Dec 2026. Start with `docs/HANDOFF.md`, then `docs/CONTEXT.md`.

```bash
npm install
npm test            # every rule's tests, the 630-case leave golden, the service
npm run typecheck
npm start           # service on :4100 (POLICY_PORT, POLICY_RULES_DIR or TENANT, POLICY_KEY)
```

```bash
curl -s localhost:4100/v1/decide -H 'content-type: application/json' -d '{
  "subject": { "attributes": { "persona": "shopfloor", "locationKind": "plant" } },
  "asOf": "2026-12-07",
  "questions": [ { "q": "leave.notice", "context": { "leaveType": "PL" } } ] }'
```

| Path | What |
|---|---|
| `packages/policy` | Rule schema, question catalogue, evaluator, loader |
| `apps/policy` | The HTTP service: `POST /v1/decide`, `GET /v1/rules`, `GET /healthz` |
| `packages/contract` | The policy contract shared with One App |
| `config/policy/msil` | MSIL's rules and their tests |
| `docs` | Handoff, context, decisions, plan, decks, research |
| `reference/one-app` | How One App calls the engine (read-only copies) |
| `scripts/sync-one-app.sh` | Compare or copy the shared paths with a One App checkout |
