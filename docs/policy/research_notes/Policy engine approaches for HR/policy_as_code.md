# Approach 3: policy-as-code and the decoupled decision point (OPA, Cedar, Cerbos, Zanzibar-style ReBAC)

Research notes, current to 14 Dec 2026. Repo and package facts marked "checked 14 Dec 2026" come from the GitHub API and `npm view` on that date. Anything older than 2025 is labelled with its year. Vendor claims are labelled as such.

## 1. Architecture: the XACML vocabulary (PAP / PDP / PEP / PIP) and why the split survives

### Takeaway
XACML (OASIS) as a language and protocol lost the market, but its four-role split survived. The roles are: where policy is administered (PAP), where decisions are made (PDP), where they are enforced (PEP), and where the PDP gets the facts it lacks (PIP). Every modern engine (OPA, Cedar/AVP, Cerbos, OpenFGA) uses this split. Since January 2026 the PEP-to-PDP call also has a standard: the OpenID AuthZEN Authorization API 1.0.

### Cited Findings
- XACML defines an architecture with a Policy Administration Point (authoring and storing policy), a Policy Decision Point (evaluates requests against policy), a Policy Enforcement Point (intercepts the request and enforces the decision) and a Policy Information Point (supplies attribute values the PDP needs). — [Wikipedia: XACML](https://en.wikipedia.org/wiki/XACML)
- In May 2013 Forrester's Andras Cser wrote that XACML is "largely dead or will be transformed". His reasons: the PDP does complex things it does not tell the PEP about, the model is unsuited to cloud and distributed deployment, and commercial support is "non-existent". — [Forrester, "XACML is dead" (2013)](https://www.forrester.com/blogs/13-05-07-xacml_is_dead)
- Gartner disagreed at the time and called XACML "a fine example of an externalized authorization management technology, of which the world needs more" (2013). — [The Register (2013)](https://www.theregister.co.uk/2013/05/12/xacml_analyst_brawl/); a vendor follow-up said "the last four years have proven him wrong" — [PlainID (2017)](https://blog.plainid.com/xacml-alive-or-dead)
- The OpenID Foundation approved the AuthZEN Authorization API 1.0 as a Final Specification in January 2026 (announcement dated 12 Jan 2026). A Final Specification is not revised further. — [OpenID: Authorization API 1.0 Final approved](https://openid.net/authorization-api-1-0-final-specification-approved/)
- AuthZEN calls the service that implements the API a PDP and the caller a PEP. It defines *evaluation* endpoints (one or many access decisions) and *search* endpoints (which subjects, resources or actions are permitted). "The policy language, architecture, and state management aspects of a PDP are beyond the scope of this specification." The API is transport-agnostic. — [AuthZEN Authorization API 1.0](https://openid.net/specs/authorization-api-1_0.html); [draft 00, Aug 2024](https://openid.net/specs/authorization-api-1_0-00.html)
- AWS has published a guide to fronting Amazon Verified Permissions with AuthZEN requests. — [AWS Security Blog](https://aws.amazon.com/blogs/security/how-to-support-openid-authzen-requests-with-amazon-verified-permissions)

### Inferences
- The split survives because it states the separation of concerns and assumes nothing about syntax. XACML's XML language and its PDP-heavy, attribute-fetching model were what failed. Modern engines keep the roles and change two things. Most push the PIP job onto the caller, which sends the facts as input (OPA input, Cedar entities and context, Cerbos principal and resource attributes). And they ship the PDP *to* the PEP: as a sidecar, a library or Wasm.
- One App already has this shape. The web and mobile clients and the BFF act as PEPs. `PolicyPort` plus `apps/policy` is a PDP. The BFF adapters act as PIPs, sending subject facts and `asOf`. `config/policy/<tenant>/*.json` with Studio's Rules page is a (read-only) PAP. AuthZEN is a candidate wire format if the Policy Engine ever needs to be called by third-party PEPs. Note that AuthZEN is shaped for access decisions (subject/action/resource yes or no), not for value lookups such as `leave.entitlement`.

### Gaps
- I did not fetch the OASIS XACML 3.0 standard. The role definitions above come from a secondary reference.
- I found no 2025–2026 adoption figures for XACML products.

## 2. Open Policy Agent (OPA) and Rego: model, distribution, logging, testing, Wasm, topologies, latency

### Takeaway
OPA is a general-purpose engine. It evaluates Rego (Datalog-derived) policies over JSON `input` plus JSON `data` held in memory, and it can return any JSON value, not just allow or deny. Its operational toolkit is mature:
- signed bundles over HTTP or OCI, with long-polling and delta updates;
- decision logs with masking;
- `opa test` with mocking and coverage;
- partial evaluation;
- Wasm compilation.

Typical in-process evaluation takes tens to hundreds of microseconds. Memory is the main limit, at about 20 times the JSON size.

### Cited Findings
**Data plus policy model, result shape**
- OPA describes itself as a general-purpose policy engine. Its docs define a policy as a set of rules that governs the behaviour of a software service. — [OPA philosophy](https://openpolicyagent.org/docs/philosophy)
- A compiled Wasm policy assigns its decision to `result`, which holds at most one value. An empty set means "undefined". — [OPA Wasm docs](https://www.openpolicyagent.org/docs/wasm)
- OPA 1.0 changed the default language to "Rego v1". `--v0-compatible` opts back into pre-1.0 behaviour, for example listening on `:8181` by default and v0 syntax. `opa fmt` formats v1 by default and rejects v0. — [OPA CLI reference](https://www.openpolicyagent.org/docs/cli)

**Bundles, signing, distribution**
- A bundle is a gzipped tarball of Rego, `data.json`/`data.yaml` files and an optional compiled `policy.wasm`, plus an optional `.manifest`. The manifest fields include `revision`, `rego_version` and `roots`. `roots` scopes which part of the data/policy tree a bundle owns. It defaults to `[""]`, meaning everything. — [OPA bundles](https://www.openpolicyagent.org/docs/management-bundles)
- Bundles can be fetched in two ways:
  - Short polling (`min_delay_seconds`/`max_delay_seconds`, with ETag and `304 Not Modified`).
  - Long polling (`long_polling_timeout_seconds`): the server holds the request until there is a change.
  — [OPA bundles](https://www.openpolicyagent.org/docs/management-bundles)
- **Delta bundles** carry a `patch.json` (operations `remove`, `replace`, `upsert`) that changes *data only*:
  - They cannot change policies, `roots` or `wasm`.
  - They are not persisted to disk.
  - They do not support signing, so a signing-enabled OPA rejects them unless `allow_unsigned_delta_bundles` is set.
  — [OPA bundles](https://www.openpolicyagent.org/docs/management-bundles)
- **Signing**:
  - `.signatures.json` holds JWTs (currently one signature) listing file hashes (SHA-256 and others). JSON and YAML are canonicalised before hashing.
  - Verification keys come from `--verification-key` or the `keys` config. The example uses RS256.
  - If verification fails, the *previous* bundle stays active and the failure is reported through the Status API.
  — [OPA bundles](https://www.openpolicyagent.org/docs/management-bundles)
- **Persistence**: with `persist: true`, OPA saves the last activated bundle under `./.opa/bundles/<name>/bundle.tar.gz`. On restart it loads that copy, so it can start even if the bundle server is down. — [OPA bundles](https://www.openpolicyagent.org/docs/management-bundles)
- **OCI**: bundles can be pulled from OCI registries such as `ghcr.io/...`. They are pushed with `opa build` plus `oras push`, and each image holds exactly one bundle layer. — [OPA bundles](https://www.openpolicyagent.org/docs/management-bundles)
- **OPA Control Plane** (formerly Styra's, now in the CNCF org) builds bundles from git and other data sources and deploys them to S3-compatible storage on AWS, GCP and Azure. — [OPA blog, 20 Aug 2025](https://www.openpolicyagent.org/blog/note-from-teemu-tim-and-torin-to-the-open-policy-agent-community-2dbbfe494371); latest release v0.11.0 on 18 Nov 2026 — [GitHub: opa-control-plane](https://github.com/open-policy-agent/opa-control-plane) (checked 14 Dec 2026)

**Decision logs**
- Each event records:
  - `decision_id`, `trace_id`, `span_id`;
  - `bundles[_].revision` (the policy version used);
  - `path`, `query`, `input`, `result`, `requested_by`;
  - an RFC 3339 `timestamp`, `metrics` and `labels`;
  - `erased`/`masked` lists;
  - `nd_builtin_cache`, which records inputs and outputs of non-deterministic built-ins (for example time and HTTP) "for debugging and decision replay".
  — [OPA decision logs](https://www.openpolicyagent.org/docs/management-decision-logs)
- Upload and storage:
  - Logs are uploaded as gzipped JSON batches to `POST /logs` (or a configured resource), with retry and exponential backoff.
  - `console: true` writes them to stdout instead.
  - A `system.log.mask` policy can erase or upsert fields under `/input`, `/result` or `/nd_builtin_cache` before upload.
  - A `drop` rule suppresses events.
  - `max_decisions_per_second` rate-limits buffering.
  — [OPA decision logs](https://www.openpolicyagent.org/docs/management-decision-logs)

**Partial evaluation and data filtering**
- `opa eval --partial` with `--unknowns` evaluates a policy with some inputs left unknown and returns residual conditions. This is the basis for translating a policy into database filters. — [OPA CLI](https://www.openpolicyagent.org/docs/cli)
- `opa build -O=1` (recommended) and `-O=2` (aggressive) use partial evaluation to make policies linear and faster. `-O=0`, no optimisation, is the default. — [OPA policy performance](https://www.openpolicyagent.org/docs/policy-performance)
- Styra's EOPA, built for "data heavy workloads, with data-filtering functionality included" (DynamoDB, Postgres, Neo4j integrations), was donated to the OPA community. Styra's SDKs were also contributed, including TypeScript, React and a "UCAST-Prisma" library for turning policy into Prisma queries. — [OPA blog, Aug 2025](https://www.openpolicyagent.org/blog/note-from-teemu-tim-and-torin-to-the-open-policy-agent-community-2dbbfe494371); [EOPA README](https://github.com/open-policy-agent/eopa)

**Testing**
- How `opa test` works:
  - It runs every rule prefixed `test_`.
  - `--run/-r` filters tests by regex. `-v` gives verbose output.
  - `--fail-on-empty` fails CI when no tests matched.
  - `--var-values` shows the values behind a failing expression.
  - `--format=json` gives machine-readable output.
  — [OPA policy testing](https://www.openpolicyagent.org/docs/policy-testing)
- Tests can be table-driven, for example `test_x[note] if { some note, tc in {...} }`, with cases loaded from JSON or YAML data. — [OPA policy testing](https://www.openpolicyagent.org/docs/policy-testing)
- The `with` keyword mocks `input`, `data`, rules, functions *and built-ins*, as long as the arity matches. — [OPA policy testing](https://www.openpolicyagent.org/docs/policy-testing)
- `opa test --coverage` reports covered and uncovered lines. `--threshold` exits non-zero below a coverage percentage. — [OPA CLI](https://www.openpolicyagent.org/docs/cli)
- `opa check --strict` turns on compiler strict mode. `opa fmt --fail` fails CI if a file is not formatted. — [OPA CLI](https://www.openpolicyagent.org/docs/cli)
- Regal (Rego linter) is in the CNCF org. Its latest release is v0.43.0 (29 Sep 2026), with commits as recently as 8 Dec 2026. — [GitHub: regal](https://github.com/open-policy-agent/regal) (checked 14 Dec 2026)

**WebAssembly (runs in Node and browsers)**
- `opa build -t wasm -e <entrypoint>` compiles a policy to Wasm. The npm SDK `npm-opa-wasm` is the recommended way to evaluate it in JavaScript, and there is a Node example. — [OPA Wasm docs](https://www.openpolicyagent.org/docs/wasm)
- Limits of Wasm mode:
  - Some built-ins "are not and probably never will be natively supported in Wasm" (example: `http.send`). The host must implement them through `opa_builtin0..4` imports.
  - Wasm uses decimal arithmetic rounded to 18 significant digits, while the Go interpreter uses binary floating point. For example, `1 - 0.9` gives `0.1` in Wasm and `0.10000000000000000002` in Rego. Policies that compute money or hours can therefore differ between the two runtimes.
  — [OPA Wasm docs](https://www.openpolicyagent.org/docs/wasm)
- The npm package `@open-policy-agent/opa-wasm` is at 1.10.0, last released 8 Nov 2024, so there has been no release in about two years. The GitHub repo was last pushed in July 2026. — [GitHub: npm-opa-wasm](https://github.com/open-policy-agent/npm-opa-wasm); [npm](https://www.npmjs.com/package/@open-policy-agent/opa-wasm) (checked 14 Dec 2026)
- `@open-policy-agent/opa` (TypeScript SDK) is at 2.0.0, published Sep 2025. It succeeds `@styra/opa`, whose last release was 1.7.10 in Apr 2025. — [npm](https://www.npmjs.com/package/@open-policy-agent/opa) (checked 14 Dec 2026)

**Topologies, concurrency, latency, memory**
- OPA's docs give the latency budget for microservice API authorisation as "in the order of 1 millisecond". The sample `opa bench` output for an RBAC example shows 45,032 ns/op (about 45 µs). — [OPA policy performance](https://www.openpolicyagent.org/docs/policy-performance)
- Evaluation of a single query is single-threaded: embedders must dispatch concurrent queries themselves. The OPA server uses multiple cores. — [OPA policy performance](https://www.openpolicyagent.org/docs/policy-performance)
- Rule indexing and the "linear fragment" keep evaluation near constant time as rules grow. Comprehension indexing turns an O(n²) group-by into O(n). — [OPA policy performance](https://www.openpolicyagent.org/docs/policy-performance)
- **Memory**:
  - Raw JSON data loaded into OPA uses "approximately 20x more memory" than serialised; 8 MB of JSON (100,000 permission objects) takes about 160 MB of RAM.
  - 10,000 ACL-style rules use about 130 MB; 100,000 rules use about 1.1 GB.
  - Peak memory during bundle swaps exceeds steady state. Set `GOMEMLIMIT` below the container limit.
  — [OPA policy performance](https://www.openpolicyagent.org/docs/policy-performance)
- In the Cedar paper's benchmark (Rego 0.61.0, in-memory, EC2 m5.4xlarge), OPA's median latency on a Google-Drive-like model rose from 76 µs at 5 entities per type to 676 µs at 50. Its p99 rose from 391 µs to 1,933 µs. — [Cedar paper, arXiv 2403.04651v2 §5.2](https://arxiv.org/abs/2403.04651)

### Inferences
- OPA can run in three places:
  - **Sidecar or host daemon** next to each service: the REST API on localhost, bundles pulled from a server. This is the canonical OPA deployment.
  - **Library**: the Go `rego` package, or Wasm in Node or the browser.
  - **Central service**: one PDP cluster.

  The bundle, decision-log and status APIs are the same in all three. Only network hops and data freshness differ.
- For a Node BFF there are two ways in:
  - Wasm (in-process, but the npm SDK is stale and missing built-ins have to be supplied by the host);
  - the OPA server as a sidecar, called through `@open-policy-agent/opa` over HTTP. This adds a loopback hop, typically sub-millisecond, though I did not measure it.

### Gaps
- **Discovery** (OPA fetching its own configuration from a "discovery bundle") is referenced in the bundle docs (`discovery.signing`), but I did not read the Discovery page itself.
- OPA documents no default maximum bundle size; I found none in the bundles page.
- There are no published p50/p99 numbers for npm-opa-wasm in Node.
- I did not verify the inter-query cache for `http.send` in this pass.

## 3. OPA project status in 2026 and what happened to Styra

### Takeaway
OPA is healthy and independent of any one vendor. It is CNCF graduated, Apache-2.0, released monthly (v1.23.2 on 9 Dec 2026), and its repo was pushed the day these notes were written. Styra as a commercial vendor effectively ended in August 2025, when OPA's creators and much of the Styra team joined Apple. Styra's open tooling (EOPA, OPA Control Plane, SDKs, Regal) was moved into the CNCF org. EOPA has since been archived. I found no current Styra commercial offering.

### Cited Findings
- On 20 Aug 2025 OPA's creators (Teemu Koponen, Tim Hinrichs, Torin Sandall) and "many team members from Styra" joined Apple, "an existing OPA user". The announcement said:
  - OPA "remains a CNCF graduated open source project" with "no changes to the project governance or licensing".
  - The maintainer list is unchanged except that affiliations moved from Styra to Apple.
  - Monthly releases continue.
  - The 2025 roadmap covers language extensions, type checking, tooling, partial evaluation, performance, and the decision API and logging.
  — [OPA blog](https://www.openpolicyagent.org/blog/note-from-teemu-tim-and-torin-to-the-open-policy-agent-community-2dbbfe494371)
- The same post: EOPA, OPA Control Plane, the SDKs and Regal move to the CNCF OPA GitHub org. The Rego Playground "continues to be operated by Styra". Styra DAS is not mentioned. — [OPA blog](https://www.openpolicyagent.org/blog/note-from-teemu-tim-and-torin-to-the-open-policy-agent-community-2dbbfe494371)
- Press coverage described the move as an acqui-hire: there was no public filing or press release of Apple acquiring Styra itself. — [heise (Aug 2025)](https://www.heise.de/en/news/Apple-acquires-developer-of-the-Open-Policy-Agent-10574287.html); [Open Source For You](https://www.opensourceforu.com/2025/08/apple-acquires-open-policy-agent-developers-while-cncf-retains-control-of-open-source-project/)
- A competitor's commentary says the "OSS community [will] maintain Styra products", meaning no vendor support (vendor source). — [Oso](https://www.osohq.com/post/opa-maintainers-join-apple-oss-community-to-maintain-styra-products)
- A 2026 vendor-review site found no current Styra price list or support offering. — [startwithidentity.com](https://startwithidentity.com/vendors/authorization/styra-opa/) (secondary)
- **EOPA is archived on GitHub.** The last push was 26 Jun 2026, the last release v1.45.1 on 6 Nov 2025, and the README asks for volunteers to maintain it. — [GitHub: eopa](https://github.com/open-policy-agent/eopa) (checked 14 Dec 2026)
- **Repo status, checked 14 Dec 2026:**
  - OPA: latest release v1.23.2 (9 Dec 2026), about 12.6k stars, Apache-2.0. — [GitHub: opa](https://github.com/open-policy-agent/opa)
  - OPA Control Plane: v0.11.0 (18 Nov 2026). — [GitHub: opa-control-plane](https://github.com/open-policy-agent/opa-control-plane)
  - Regal: active, with commits in Dec 2026. — [GitHub: regal](https://github.com/open-policy-agent/regal)

### Inferences
- The core engine and its tooling are actively maintained. The *commercial management plane* niche Styra DAS filled (policy authoring UI, impact analysis, decision-log store) now has no vendor. Teams build it themselves from OPA Control Plane, git and a log sink, or buy from third parties such as Permit.io/OPAL.
- The data-heavy and data-filtering features (EOPA) are open source but archived. Relying on them means carrying a fork.

### Gaps
- I could not confirm whether Styra Inc. still exists as a legal entity, or what happened to Styra DAS customers.
- I did not check Apple's public statements, if any.

## 4. Policy-as-code beyond access control: admission control, data filtering, business rules (pricing, eligibility, limits)

### Takeaway
OPA is explicitly general-purpose: Kubernetes admission control, infrastructure and CI policy, API authorisation, data filtering. It returns arbitrary JSON, so it *can* return "annual days = 18" or "cap = 50 hours". Cedar is deliberately allow/deny only. Cerbos is allow/deny plus optional "outputs". I found no primary source recommending OPA for pricing or eligibility calculation, and no named public case study of it being used that way.

### Cited Findings
- Commonly listed OPA use cases are admission control, authorisation, ACLs, RBAC, IAM and ABAC. — [Oso: OPA examples and use cases](https://www-webflow.osohq.com/learn/open-policy-agent-examples-and-use-cases) (vendor; search snippet)
- OPA docs use business-flavoured policy examples, for example "all public servers must use HTTPS". They frame decoupling as making policy "adaptable to changing business requirements". — [OPA docs](https://www.openpolicyagent.org/docs); [OPA philosophy](https://openpolicyagent.org/docs/philosophy)
- Cedar's authorisation result is a decision (Allow or Deny) plus diagnostics. Cedar has no general loops, "rudimentary string matching", and limits searching to set membership and the entity hierarchy. — [Cedar paper](https://arxiv.org/abs/2403.04651)
- An independent benchmark (Doyensec for Teleport, June 2025) concluded:
  - Rego is "expressive but error-prone" (runtime exceptions, non-determinism, extensibility risks).
  - Cedar is "safe and deterministic with strong validation, but less flexible outside typical access control".
  - OpenFGA is "simple and scalable for relationship-based models, but not suited to complex logic".
  — [Teleport/Doyensec, 4 Jun 2025](https://goteleport.com/blog/benchmarking-policy-languages/)
- Cerbos rule outputs can return strings, numbers, booleans, maps or lists when a rule activates or its condition is not met. They are documented as a way to tell the user *why*, for example "System can only be accessed between 0800 and 1800", with a warning that heavy use affects performance. — [Cerbos outputs](https://docs.cerbos.dev/cerbos/latest/policies/outputs)

### Inferences
- For One App's split:
  - **Access decisions** (which Studio editors can edit which content; HR approver scopes; whether a placement is visible to a cohort) fit policy-as-code engines well.
  - **Business-rule *values*** (leave entitlement days, notice periods, overtime caps, carry-forward) do not fit Cedar at all, since it can only allow or deny. OPA can express them but they sit awkwardly there, because Rego must compute and return structured values.
  - **Effective-dated rule versions** with a human-readable reason (what phase 1 already does) are not a native concept in any of these engines (see section 8).
- A common pattern is to keep value-type rules in a rules or config engine, like the current `@one/policy`, and use policy-as-code only for the yes/no gate. The yes/no gate can also consult values, by passing them in as input.

### Gaps
- I found no public engineering write-up (Netflix, Pinterest, Airbnb, etc.) of using OPA or Cedar for HR-style entitlement or overtime calculation. I also found no maintainer guidance explicitly advising against it.

## 5. AWS Cedar and Amazon Verified Permissions (AVP)

### Takeaway
Cedar is a deliberately small, analysable authorisation language:
- `permit`/`forbid` with default deny, where forbid overrides permit;
- typed entities in a hierarchy, with schema validation;
- no loops;
- an SMT encoding for proving policy properties.

It is single-digit to low-double-digit microseconds per decision, 28–81 times faster than OpenFGA and Rego in its authors' benchmark. Cedar runs in-process in Node via `@cedar-policy/cedar-wasm`, and has been a CNCF Sandbox project since Oct 2025. AVP is managed Cedar, at $5 per million single authorisation requests since June 2025.

### Cited Findings
**Language design (Cedar paper, OOPSLA 2024; arXiv 2403.04651)**
- Policies are `permit` or `forbid`. Cedar denies by default, and any applicable `forbid` overrides permits. — [Cedar paper](https://arxiv.org/abs/2403.04651)
- Entities form a DAG of parent relations, with `in` used for membership. RBAC is expressed through group membership. — [Cedar paper](https://arxiv.org/abs/2403.04651)
- Schemas declare entity types, attributes, and the actions and request shapes they apply to. The validator uses optional typing to catch type errors and misspelt attributes, at about O(n·a) cost (policy size × number of actions). — [Cedar paper](https://arxiv.org/abs/2403.04651)
- Evaluation has no side effects and no general loops, and the decision does not depend on policy order. — [Cedar paper](https://arxiv.org/abs/2403.04651)
- **Analysability**: policies compile to SMT with a decidable, sound and complete encoding. Equivalence checking of two policy sets returns a concrete counterexample request if they differ. Encoding and solving took 75.1 ms on average. The per-benchmark medians (CVC5) were:
  - github: 27.1 ms encode + 33.8 ms solve;
  - TinyTodo: 52.2 ms + 67.4 ms.
  — [Cedar paper](https://arxiv.org/abs/2403.04651)
- **Verification**: Cedar is formalised in Lean, with proofs of forbid-trumps-permit, default deny, explicit allow, sound slicing and validation soundness. The Lean model is differentially tested against the Rust implementation with cargo-fuzz, and this found "nearly two dozen bugs" since the project began. — [Cedar paper](https://arxiv.org/abs/2403.04651)
- A symbolic compiler, `cedar-policy-symcc`, is released separately; its latest release is v0.9.1 (25 Nov 2026). — [GitHub: cedar-policy/cedar](https://github.com/cedar-policy/cedar) (checked 14 Dec 2026)

**Performance (authors' benchmark; Cedar 3.0.1 vs Rego 0.61.0 vs OpenFGA; in-memory, m5.4xlarge; 100,000 requests per datapoint)**
- gdrive model: Cedar's median was 4.0 µs at 5 entities per type and 5.0 µs at 50, with p99 under 10 µs. — [Cedar paper §5.2](https://arxiv.org/abs/2403.04651)
- github model: Cedar's median was about 11 µs, with p99 under 20 µs. OpenFGA's median was 235 µs to 746 µs. — [Cedar paper §5.2](https://arxiv.org/abs/2403.04651)
- Average median speed-ups for Cedar:

  | Benchmark | vs OpenFGA | vs Rego |
  |---|---|---|
  | gdrive | 28.7× | 60.4× |
  | github | 34.4× | 80.8× |
  | TinyTodo | 35.2× | 42.8× |

  These figures exclude data loading: "all policies and entity data are available in memory". — [Cedar paper §5.2](https://arxiv.org/abs/2403.04651)
- An AWS blog repeats the speed-up as "42–60 times faster than Rego" (vendor). — [AWS Security Blog: migrating from OPA to AVP](https://aws.amazon.com/blogs/security/migrating-from-open-policy-agent-to-amazon-verified-permissions)
- Doyensec's independent test suite (SPEF, 27 cases, 2025) gives pass/fail, not latencies. On set operations Cedar passed at 1k, 10k and 100k elements; Rego failed at 1k; OpenFGA failed at 10k and 100k. The authors call the results early, partly predicted, and say they "wouldn't encourage" using them to compare engines. — [Teleport/Doyensec](https://goteleport.com/blog/benchmarking-policy-languages/)

**SDKs, project status, time support**
- Cedar's core is Rust (`cedar-policy` crate). `cedar-wasm` is the Wasm interface for JavaScript and TypeScript. The npm entry points are `@cedar-policy/cedar-wasm` (ESM), `/nodejs` (CommonJS) and `/web`. — [GitHub: cedar-policy/cedar](https://github.com/cedar-policy/cedar)
- npm `@cedar-policy/cedar-wasm` is at 4.15.0, last modified 16 Nov 2026. The Rust repo was pushed on 11 Dec 2026, has about 1.95k stars and is Apache-2.0. — [npm](https://www.npmjs.com/package/@cedar-policy/cedar-wasm); [GitHub](https://github.com/cedar-policy/cedar) (checked 14 Dec 2026)
- Cedar was accepted into the CNCF Sandbox on 8 Oct 2025. — [AWS Open Source Blog](https://aws.amazon.com/blogs/opensource/cedar-joins-cncf-as-a-sandbox-project); [InfoQ, Jan 2026](https://www.infoq.com/news/2026/01/cedar-joins-cncf-sandbox); [CNCF project page](https://www.cncf.io/projects/cedar/)
- Cedar has a `datetime` extension, on by default in recent Rust crates. It provides `datetime`, `duration`, `offset`, `durationSince`, `toDate` and `toTime`, with millisecond precision. — [docs.rs cedar-policy-core features](https://docs.rs/crate/cedar-policy-core/4.9.0/features); [Cedar RFC 0080 (mirror)](https://adpaco-aws.github.io/rfcs/0080-datetime-extension.html)

**Amazon Verified Permissions (managed Cedar PDP)**
- On 12 Jun 2025 AWS cut single authorisation requests (`IsAuthorized`, `IsAuthorizedWithToken`) by "up to 97%", to $5 per million. Batch and policy-management prices were unchanged. — [AWS What's New, 12 Jun 2025](https://aws.amazon.com/about-aws/whats-new/2025/06/amazon-verified-permissions-reduces-price/)
- Current pricing page:
  - Single requests: $0.000005 each.
  - Batch requests: $0.00015 each for the first 40M per month, then $0.000075 for the next 60M.
  - Policy-management calls: $0.00004 each.
  — [AVP pricing](https://aws.amazon.com/verified-permissions/pricing/)
- Earlier tiered pricing (pre-June 2025): $150 per million for the first 40M per month, $75 per million for the next 60M, $40 per million beyond that. — [dev.to AWS Builders write-up](https://dev.to/aws-builders/authorization-and-amazon-verified-permissions-a-new-way-to-manage-permissions-part-vii-audit-and-pricing-2k5) (secondary)
- AVP holds policies, templates and schema in "policy stores". — [What is AVP](https://docs.aws.amazon.com/verifiedpermissions/latest/userguide/what-is-avp.html)

### Inferences
- At One App's scale (tens of thousands of employees, a few decisions per screen), AVP costs are trivial: 10M decisions a month is about $50. But AVP is a network call to an AWS region, which conflicts with "one synthetic database per system of record" only if it becomes the PIP. The real objection is that it adds a cloud dependency. Embedded `cedar-wasm` gives the same semantics with no service at all.
- Cedar's design fits One App's access questions well:
  - "Studio editor X may edit content Y if Y.tenant == X.tenant and Y.section in X.sections";
  - "an HR approver may approve requests where resource.plant in principal.plants and resource.grade <= principal.maxGrade".

  Schema validation and SMT equivalence checks give a safety net that hand-written TS conditions lack.

### Gaps
- I found no published latency figures for `cedar-wasm` in Node, as opposed to native Rust, and no Wasm start-up cost.
- I did not verify AVP quotas (policy store size, requests per second) or AVP's regional availability in India (ap-south-1).
- I did not confirm whether `cedar-wasm` 4.15 exposes the datetime extension, though it is likely, since it wraps the same crate.

## 6. Cerbos: YAML policies, stateless PDP, Cerbos Hub, embedded PDP

### Takeaway
Cerbos is an Apache-2.0, stateless PDP. Policies are YAML resource, principal and role policies, with conditions written in Google's CEL. It adds "derived roles" (contextual roles computed from attributes) and a `PlanResources` API that turns policy into a query plan for data filtering. Cerbos Hub, the commercial service, compiles policies into embedded Wasm PDP bundles that run in Node, browsers and, per its docs, React Native.

### Cited Findings
- Cerbos conditions are CEL expressions over principal, resource and request attributes, written under `condition: match: expr:`. Policy variables avoid repeating expressions. — [Cerbos conditions](https://docs.cerbos.dev/cerbos/latest/policies/conditions)
- Derived roles extend RBAC roles dynamically: a name, `parentRoles` and a condition, imported into resource policies with `importDerivedRoles`. — [Cerbos README](https://github.com/cerbos/cerbos); [Cerbos conditions](https://docs.cerbos.dev/cerbos/latest/policies/conditions)
- `PlanResources` answers "which resources of kind X can this principal access?". It returns ALWAYS_ALLOWED, ALWAYS_DENIED or CONDITIONAL with an expression tree, built from cel-go residual ASTs. Adapters such as the Prisma one turn this into database queries. — [Cerbos blog: filtering data using authorization logic](https://www.cerbos.dev/blog/filtering-data-using-authorization-logic)
- Rule outputs (`output.when.ruleActivated` / `conditionNotMet`) appear in `CheckResources` responses as `{src, val}`, alongside `meta.actions[].matchedPolicy`. — [Cerbos outputs (v0.58 docs)](https://docs.cerbos.dev/cerbos/latest/policies/outputs)
- Embedded PDPs:
  - They evaluate policy bundles downloaded from Cerbos Hub locally as Wasm, with no network call to a PDP.
  - The JavaScript client needs Node 18+ and a Cerbos Hub account.
  - Docs state React Native apps can use the JS SDK; native iOS and Android SDKs are planned.
  - A 2025 update added an `onDecision` hook for audit logs of local decisions.
  — [Cerbos Hub ePDP docs](https://docs.cerbos.dev/cerbos-hub/deployments-epdp-rules); [npm @cerbos/embedded](https://npmjs.org/package/@cerbos/embedded); [Cerbos blog: audit logs for ePDPs](https://cerbos.dev/blog/audit-logs-for-cerbos-hub-embedded-pdps)
- Package and repo status:
  - `@cerbos/embedded` is deprecated in favour of `@cerbos/embedded-client` (0.8.4, Nov 2026), described as for "server-side Node.js and browser-based applications".
  - `@cerbos/http` (client for a PDP server) is at 0.30.3.
  - cerbos/cerbos: latest release v0.58.0 (23 Nov 2026), about 4.7k stars, Apache-2.0.
  — [npm](https://www.npmjs.com/package/@cerbos/embedded-client); [GitHub: cerbos](https://github.com/cerbos/cerbos) (checked 14 Dec 2026)

### Inferences
- Cerbos's YAML plus CEL is the most readable of the three for non-specialists. Derived roles map naturally onto "HR approver for plant P". Outputs give a ready-made "why" channel.
- The embedded (in-process) path depends on the commercial Cerbos Hub to build bundles. The fully open-source path is a Cerbos PDP server or sidecar called over HTTP/gRPC.

### Gaps
- I found no published Cerbos latency numbers, only qualitative claims of "instant" decisions.
- I did not verify Cerbos's policy test format (`cerbos compile` with test suites), scoped (multi-tenant) policies, or Cerbos Hub pricing in this pass.

## 7. Relationship-based access control (Zanzibar, OpenFGA, SpiceDB) and when ReBAC vs ABAC vs RBAC fits

### Takeaway
ReBAC (Zanzibar-style) *stores* authorisation data as relationship tuples inside the PDP and answers checks against that graph. It suits sharing, nesting and ownership at scale, but makes the PDP a stateful system that must be kept in sync with the source data. ABAC engines (Cedar, OPA, Cerbos) keep data in the systems of record and have it passed in at request time. RBAC is a subset of either.

### Cited Findings
- Google's Zanzibar (USENIX ATC 2019) stores "trillions of access control lists" and handles "millions of authorization requests per second". It reports p95 latency "less than 10 milliseconds" and availability "greater than 99.999% over 3 years". It serves "hundreds of client services" (Calendar, Cloud, Drive, Maps, Photos, YouTube) and provides "external consistency" that respects the causal order of user actions. — [Zanzibar, USENIX ATC 2019](https://www.usenix.org/conference/atc19/presentation/pang)
- Airbnb's Himeji (2021), modelled on Zanzibar:
  - Three layers: orchestration, a sharded and replicated in-memory cache (~98% hit-rate target), and Aurora storage.
  - Cache invalidation comes from change-data-capture (SpinalTap) into Kafka.
  - It reports 850k entities/sec throughput, p99 latency of 12 ms and 99.999% availability.
  - Airbnb built Airflow and Spark tooling to port existing permission data.
  — [InfoQ, May 2021](https://www.infoq.com/news/2021/05/airbnb-himeji)
- Secondary sources say Himeji took more than a year of work from a dedicated team. — [Oso on Zanzibar](https://www.osohq.com/post/zanzibar) (vendor; snippet)
- Carta rebuilt its permissions system on Zanzibar concepts in 2019, finding no open-source implementation available then. — [Building Carta](https://medium.com/building-carta/authz-cartas-highly-scalable-permissions-system-782a7f2c840f) (snippet only; full post not fetched)
- **OpenFGA**:
  - It joined the CNCF Sandbox in 2022; sources differ on Sep or Dec 2022.
  - It moved to Incubating on 28 Oct 2025, announced 11 Nov 2025.
  - Named production adopters include Canonical, Docker, Grafana Labs, Headspace and Sourcegraph.
  — [CNCF blog](https://www.cncf.io/blog/2025/11/11/openfga-becomes-a-cncf-incubating-project/); [OpenFGA announcement](https://openfga.dev/blog/incubation-announcement); [OpenFGA project](https://openfga.dev/project)
- Repo and SDK status: OpenFGA v1.23.1 (10 Dec 2026), Node SDK `@openfga/sdk` 0.9.8 (Nov 2026). SpiceDB (AuthZed, Apache-2.0) v1.57.1 (10 Nov 2026), Node client `@authzed/authzed-node` 1.6.1. — [GitHub: openfga](https://github.com/openfga/openfga); [GitHub: spicedb](https://github.com/authzed/spicedb) (checked 14 Dec 2026)
- Auth0/Okta's guidance (Oct 2025):
  - ReBAC is "relationship-first", for collaboration, nested hierarchies and group-based indirect access.
  - ABAC fits when the challenge is attribute rules.
  - OpenFGA keeps data as tuples in its own database, and checks are a network call to it. Cedar needs no extra infrastructure, but the app must fetch attributes and build entities for every request.
  - "If your data can live in a centralized database, ReBAC with OpenFGA could be the way to go"; otherwise ABAC with Cedar.
  — [Auth0 blog, 15 Oct 2025](https://auth0.com/blog/rebac-abac-openfga-cedar/) (OpenFGA's sponsor)

### Inferences
- One App's access questions are almost all **attribute-based**: plant, grade, shift, department, tenure, persona. The hierarchies are shallow (plant to region, content to section). That favours ABAC (Cedar or Cerbos) over ReBAC.
- ReBAC becomes worth it only if One App gains user-to-user or user-to-object sharing graphs: delegated approvals, team ownership of Studio content, "my reports' reports". Even then the Zanzibar pattern forces a tuple-sync pipeline from SuccessFactors or other HR systems into the PDP, which strains the "adapters never read another system's file" rule. The Himeji example shows how much engineering that sync takes.

### Gaps
- I did not fetch the SpiceDB docs or the full Carta post.
- I found no independent 2026 latency benchmark for OpenFGA or SpiceDB beyond the Cedar paper's OpenFGA numbers.

## 8. Time and effective dating in policy-as-code

### Takeaway
None of OPA, Cedar or Cerbos has a native concept of a rule version "in force from date A to date B". Time-bounded rules are written as conditions that compare a time value, either from the request (input or context) or from a non-deterministic built-in clock, with dates held in policy or data. Policy history is the bundle or git revision, recorded per decision in logs. One App's phase-1 `asOf` plus versioned rules is closer to HR "effective dating" than anything these engines provide.

### Cited Findings
- OPA decision logs record `bundles[_].revision` per decision. They also record `nd_builtin_cache`, which captures non-deterministic built-in values such as the current time, "for debugging and decision replay". — [OPA decision logs](https://www.openpolicyagent.org/docs/management-decision-logs)
- In `opa test`, built-ins can be replaced with `with`, so a clock built-in can be mocked to test date boundaries. — [OPA policy testing](https://www.openpolicyagent.org/docs/policy-testing)
- Delta bundles update data without changing policy. Snapshot bundles carry a `revision` in `.manifest`. — [OPA bundles](https://www.openpolicyagent.org/docs/management-bundles)
- Cedar's `datetime` extension supports instants with millisecond precision and durations (`durationSince`, `toDate`, `toTime`, `offset`), typically compared against a time passed in `context`. — [docs.rs features](https://docs.rs/crate/cedar-policy-core/4.9.0/features); [RFC 0080](https://adpaco-aws.github.io/rfcs/0080-datetime-extension.html)
- Cerbos's documented outputs example gates access by working hours (0800–1800), which shows that time conditions in CEL are idiomatic. — [Cerbos outputs](https://docs.cerbos.dev/cerbos/latest/policies/outputs)

### Inferences
- To get effective dating in these engines:
  1. Put `valid_from`/`valid_to` in data, or in policy constants.
  2. Have the caller send `asOf` as input. Avoid the engine clock, so decisions are reproducible and back-dated questions such as "what applied on 1 Apr?" work.
  3. Select the version by comparing the two.

  Retro-active questions need older versions still loaded, so history has to live in data, not only in git.
- Using the engine clock (`time.now_ns`) makes replay depend on the logged `nd_builtin_cache`. Passing `asOf` explicitly, as phase 1 does, is simpler and deterministic.

### Gaps
- I found no first-party OPA, Cedar or Cerbos guidance specifically about effective-dated (bitemporal) rule versions.

## 9. Explanation: can these engines say *why*?

### Takeaway
Yes, but at different depths:
- **Cedar** returns the IDs of the determining policies with every decision, plus any policies that errored.
- **Cerbos** returns the matched policy and author-written outputs.
- **OPA** offers trace and explain modes for debugging, and decision logs. A user-facing "why" in OPA has to be written into the policy's result.

None produces a plain-language reason unless the author writes one.

### Cited Findings
- Cedar's response is Allow or Deny plus diagnostics. The diagnostics list the determining policies (the permits that were satisfied for Allow, or the forbids for Deny) and any policies that errored. — [Cedar paper](https://arxiv.org/abs/2403.04651)
- Cerbos returns `outputs[] {src, val}` per matching rule (for example a denial message) and `meta.actions[].matchedPolicy`. — [Cerbos outputs](https://docs.cerbos.dev/cerbos/latest/policies/outputs)
- `opa eval --explain` accepts `off`, `full`, `notes`, `fails` and `debug`. `opa test --var-values` shows the values behind a failure. — [OPA CLI](https://www.openpolicyagent.org/docs/cli); [OPA policy testing](https://www.openpolicyagent.org/docs/policy-testing)
- OPA decision logs carry `ids` and `rule_labels` when rules have metadata annotations. — [OPA decision logs](https://www.openpolicyagent.org/docs/management-decision-logs)
- Windley (2025) names the lack of immediate feedback as a core usability problem of policy languages: authors must build a full request context and simulate decisions to see an effect. — [Windley, Apr 2025](https://windley.com/archives/2025/04/why_do_policy_languages_feel_so_hard.shtml)

### Inferences
- One App's `PolicyWhy` (rule ID, version, dates, reason in words) maps most directly onto Cedar's determining-policy IDs, if each policy carries `@id` and `@reason` annotations, or onto Cerbos outputs. In OPA it would be a convention: return `{allow, reasons: [...]}` from the policy.

### Gaps
- I did not verify the exact shape of OPA `--explain=notes` output, or whether Cedar annotations are returned in the Wasm API response.

## 10. Who authors, and governance (GitOps, review, CI)

### Takeaway
All three engines assume engineers author policy as code in git: PR review, CI running tests and linters, and signed bundles or compiled artefacts promoted to PDPs. Business users are served only by a UI or vendor layer on top (Cerbos Hub IDE, Permit.io, natural-language authoring pitches), or by turning business parameters into *data* that the policies read.

### Cited Findings
- OPA's CI toolkit:
  - `opa test` (with `--fail-on-empty`, `--coverage` and `--threshold`);
  - `opa check --strict`, `opa fmt --fail`;
  - Regal for linting;
  - bundles built by `opa build` or OPA Control Plane from git.
  — [OPA CLI](https://www.openpolicyagent.org/docs/cli); [OPA policy testing](https://www.openpolicyagent.org/docs/policy-testing); [OPA blog, Aug 2025](https://www.openpolicyagent.org/blog/note-from-teemu-tim-and-torin-to-the-open-policy-agent-community-2dbbfe494371)
- Cedar offers schema validation and SMT-based equivalence or difference checks that return counterexamples (about 75 ms on average in the paper). This supports PR review questions like "does this refactor change any decision?". — [Cedar paper](https://arxiv.org/abs/2403.04651)
- Cerbos Hub launched with a "collaborative IDE" and embedded Wasm PDPs. — [Cerbos Hub public beta announcement](https://www.cerbos.dev/news/announcing-cerbos-hub-public-beta)
- Vendor pitches for non-engineer authoring: Harness markets natural-language authoring to avoid the "Rego Tax". Permit.io markets a UI over OPA and Cedar ("everyone loves policy as code, no one wants to write Rego"). — [Harness, 2026](https://www.harness.io/blog/policy-as-code-in-2026-opa-kyverno-cedar-and-what-s-next); [Permit.io](https://www.permit.io/blog/no-one-wants-to-write-rego) (both vendor)
- Separating rule data from rule logic is argued under the banner of "policy as code or policy as data". — [The New Stack](https://thenewstack.io/policy-as-code-or-policy-as-data-why-choose/)

### Inferences
- For a manufacturer's HR team, a workable division is:
  - **HR policy owners** edit parameters (entitlement days, caps, plants, grades) through Studio. These are stored as versioned data.
  - **Engineers** own the policy logic in code.
  - **CI** runs the tests and, for Cedar, a semantic diff.

  This matches One App's current rules-as-JSON-with-tests approach.

### Gaps
- I found no study of how often security or business teams (rather than engineers) author Rego or Cedar in practice.

## 11. Scale: latency, data size, distribution, caching, multi-tenancy

### Takeaway
Policy evaluation is cheap:
- Cedar: about 4–11 µs median.
- Rego: tens to hundreds of µs.
- OpenFGA: hundreds of µs in-memory.
- Zanzibar-class central services: under 10–12 ms p99/p95 including network.

The costs at scale are **data**: OPA holds data in RAM at about 20 times the JSON size, and ReBAC needs a sync pipeline. The other cost is **distribution**: bundles, delta bundles, long polling, OCI. Multi-tenancy in OPA is handled through bundle `roots`, so tenants can own separate namespaces from separate sources.

### Cited Findings
- Latencies: Cedar 4.0–5.0 µs median on gdrive, about 11 µs on github; Rego 76–676 µs; OpenFGA 89–746 µs medians (in-memory, 2024 versions). — [Cedar paper](https://arxiv.org/abs/2403.04651)
- OPA's own budget guidance is about 1 ms per microservice authorisation decision; its sample RBAC run took about 45 µs. — [OPA policy performance](https://www.openpolicyagent.org/docs/policy-performance)
- OPA memory: about 20 times the JSON size. 100k ACL-style rules use about 1.1 GB, and memory peaks during bundle swaps. — [OPA policy performance](https://www.openpolicyagent.org/docs/policy-performance)
- Zanzibar: p95 under 10 ms at millions of requests per second. Himeji: p99 12 ms with a ~98% cache hit target. — [Zanzibar](https://www.usenix.org/conference/atc19/presentation/pang); [InfoQ: Himeji](https://www.infoq.com/news/2021/05/airbnb-himeji)
- OPA distribution features:
  - ETag/304 polling and long polling.
  - Delta bundles for data-only updates.
  - Bundles persisted to disk for cold start without the server.
  - OCI registry sources.
  - Multiple bundles with disjoint `roots`. Overlapping roots in one manifest error; overlaps across bundles are not enforced.
  — [OPA bundles](https://www.openpolicyagent.org/docs/management-bundles)
- OPAL (Permit.io, CNCF blog 2022) is a pub/sub administration layer that pushes policy and data-change notifications to OPA and Cedar agents, which then fetch from the source. It was built to address keeping PDP data fresh. — [CNCF blog: introduction to OPAL (2022)](https://www.cncf.io/blog/2022/06/27/real-time-dynamic-authorization-an-introduction-to-opal/)

### Inferences
- For One App, a single tenant (MSIL) with about 10^4–10^5 employees, any of these engines is fast enough in-process. The design question is whether the PDP gets facts *per request* (ABAC; the BFF adapters already gather persona, plant, grade and shift) or *pre-loaded* (OPA data or ReBAC tuples). Per-request keeps "one database per system of record" intact.
- Tenant-as-config maps naturally to one bundle or policy set per tenant: OPA `roots: ["tenants/msil"]`, a Cedar policy set per tenant, or an AVP policy store per tenant.

### Gaps
- AWS's multi-tenant guidance page for OPA and AVP returned 404, so per-tenant policy-store recommendations are unverified here.
- I found no figures for bundle-distribution latency across thousands of PEPs.

## 12. Critiques

### Takeaway
The main criticisms are recurring and mostly from practitioners or vendors:
- Rego's Datalog semantics are hard to learn and easy to get subtly wrong.
- Policy languages are unsuited to business authors.
- The engine solves *logic* decoupling but moves the hard problem to *data* (PIP freshness, split-brain between policy and data).
- Observability and testing need deliberate investment.
- Commercial support for OPA thinned after Styra's exit.

Cedar answers some of these with restriction: no regex, no loops, allow/deny only. The price is flexibility outside access control.

### Cited Findings
- Permit.io: Rego's Prolog and Datalog roots make it hard for mainstream developers ("no one wants to write Rego"; vendor selling an alternative). — [Permit.io](https://www.permit.io/blog/no-one-wants-to-write-rego)
- Spacelift calls Rego's learning curve "quite steep". — [Spacelift on dev.to](https://dev.to/spacelift/introduction-to-open-policy-agent-opa-rego-language-5cmg)
- A counterpoint (PacLabs) argues the criticism targets unfamiliar idioms and is mitigated by training and practice. — [PacLabs, "5 myths about policy-as-code"](https://paclabs.substack.com/p/5-myths-about-policy-as-code)
- Doyensec found Rego "error-prone": runtime exceptions, non-determinism and extensibility risks. Rego failed a 1,000-element set test that Cedar and OpenFGA passed. — [Teleport/Doyensec, 2025](https://goteleport.com/blog/benchmarking-policy-languages/)
- Wasm and Go OPA give different numeric results (decimal vs binary floating point). That is a correctness trap if the same policy runs in two places. — [OPA Wasm docs](https://www.openpolicyagent.org/docs/wasm)
- Policy-as-code still needs data: the problem shifts to defining how data is fed into the engine. — [The New Stack](https://thenewstack.io/policy-as-code-or-policy-as-data-why-choose/); OPAL exists to address stale PDP data — [CNCF blog (2022)](https://www.cncf.io/blog/2022/06/27/real-time-dynamic-authorization-an-introduction-to-opal/)
- Windley: there is no immediate feedback loop when writing policies. — [Windley, 2025](https://windley.com/archives/2025/04/why_do_policy_languages_feel_so_hard.shtml)
- Decision logs can grow without bound when built-ins like `http.send` are cached in events. Masking runs per decision and costs CPU. — [OPA decision logs](https://www.openpolicyagent.org/docs/management-decision-logs)
- Commercial-support risk for OPA: Styra's team left for Apple in Aug 2025, and EOPA is now archived. — [OPA blog](https://www.openpolicyagent.org/blog/note-from-teemu-tim-and-torin-to-the-open-policy-agent-community-2dbbfe494371); [GitHub: eopa](https://github.com/open-policy-agent/eopa)
- The 2013 critique of XACML (the PDP does opaque things the PEP is not told about; unsuited to distributed deployment) is the historical root of the "explainability and locality" design goals in Cedar and OPA. — [Forrester (2013)](https://www.forrester.com/blogs/13-05-07-xacml_is_dead)

### Inferences
- **Policy sprawl** is a risk for One App: policies spread across Rego or Cedar, TS adapters and Studio config. The mitigation is one PDP behind `PolicyPort`, every rule with an ID and a test, and decisions logged with the rule or bundle revision.
- **Split-brain**: if Studio changes cohort rules while HR data lags in an adapter, decisions will be wrong in ways no policy test catches. Passing facts per request, with `asOf`, and logging the facts used (masked) is the cheapest defence.

### Gaps
- I found no peer-reviewed measurement of Rego's learning curve. A claim that Netflix and Pinterest built their own OPA data-sync layers surfaced only in vendor material, and I could not verify it.

## 13. What embeds in a TypeScript/Node + React + React Native monorepo

### Takeaway
For in-process evaluation in the Fastify BFF, the options are:
- **`@cedar-policy/cedar-wasm`**: active, released Nov 2026, official, with Node/ESM/web builds.
- **Cerbos's embedded client**: needs Cerbos Hub.
- **OPA Wasm**: works, but the npm SDK was last released Nov 2024, and the host must supply missing built-ins.

Server-style PDPs (an OPA sidecar, a Cerbos PDP, OpenFGA, SpiceDB) are reached from Node through maintained HTTP/gRPC SDKs. For mobile, Cerbos documents React Native support for its JS SDK. I found no first-party React Native guidance for cedar-wasm or opa-wasm.

### Cited Findings
| Option | Package (checked 14 Dec 2026) | Mode | Notes |
|---|---|---|---|
| Cedar | `@cedar-policy/cedar-wasm` 4.15.0 (16 Nov 2026) | In-process Wasm | ESM default, `/nodejs` CJS, `/web` — [GitHub](https://github.com/cedar-policy/cedar), [npm](https://www.npmjs.com/package/@cedar-policy/cedar-wasm) |
| OPA (Wasm) | `@open-policy-agent/opa-wasm` 1.10.0 (8 Nov 2024) | In-process Wasm | Needs `opa build -t wasm`; host must implement e.g. `http.send`; decimal arithmetic differs — [OPA Wasm docs](https://www.openpolicyagent.org/docs/wasm), [GitHub](https://github.com/open-policy-agent/npm-opa-wasm) |
| OPA (server) | `@open-policy-agent/opa` 2.0.0 (Sep 2025; successor of `@styra/opa`) | HTTP client to an OPA sidecar or server | [npm](https://www.npmjs.com/package/@open-policy-agent/opa); [OPA blog](https://www.openpolicyagent.org/blog/note-from-teemu-tim-and-torin-to-the-open-policy-agent-community-2dbbfe494371) |
| Cerbos (embedded) | `@cerbos/embedded-client` 0.8.4 (Nov 2026); `@cerbos/embedded` deprecated | In-process Wasm, bundles from Cerbos Hub | Node 18+, Hub account; React Native supported via JS SDK per docs — [Cerbos ePDP docs](https://docs.cerbos.dev/cerbos-hub/deployments-epdp-rules) |
| Cerbos (server) | `@cerbos/http` 0.30.3 (Nov 2026) | HTTP to a PDP | Open-source PDP v0.58.0 — [GitHub](https://github.com/cerbos/cerbos) |
| OpenFGA | `@openfga/sdk` 0.9.8 (Nov 2026) | Client to a stateful server | [GitHub](https://github.com/openfga/openfga) |
| SpiceDB | `@authzed/authzed-node` 1.6.1 (Oct 2025) | gRPC client to a stateful server | [GitHub](https://github.com/authzed/spicedb) |
| AVP | AWS SDK `@aws-sdk/client-verifiedpermissions` (not checked) | HTTPS to AWS | $5 per million single requests — [AWS](https://aws.amazon.com/about-aws/whats-new/2025/06/amazon-verified-permissions-reduces-price/) |

### Inferences
- **Fit with One App's rules:**
  - An embedded Cedar or Cerbos engine inside `apps/policy` (or the embedded `PolicyPort` path) keeps "the BFF calls only ports" intact. The engine becomes another adapter behind `PolicyPort`, and the contract (`DecideRequest`/`DecideResponse`/`PolicyWhy`) need not change.
  - Access questions (`studio.canEdit`, `hr.canApprove`, cohort `eligibility.*`) map to Cedar `permit`/`forbid` with determining-policy IDs as the "why".
  - Value questions (`leave.entitlement`, `extraHours.limits`) stay in the existing JSON rules.
- **Mobile:** do not evaluate policy on device. The rule is that front ends call only the Experience API, and the BFF already returns the decisions, so on-device Wasm (and any Hermes/Wasm compatibility question) is moot unless offline decisions are needed.

### Gaps
- I did not verify whether React Native's Hermes engine can run `cedar-wasm` or `opa-wasm`, which would need WebAssembly support or a polyfill.
- I found no Node-side benchmark numbers for `cedar-wasm` or `@cerbos/embedded-client`, and did not run one.
- I did not check `@aws-sdk/client-verifiedpermissions` package details.
