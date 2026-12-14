# Approach 2: business rules engine with decision tables (BRMS, DMN, decision-table engines)

Research date: 14 Dec 2026. Sources were searched and fetched on that date. Older material is marked with its year. The target context is a TypeScript/Node monorepo (Fastify BFF, React web, React Native) with HR rules such as leave entitlement by employee type, notice periods, overtime caps per quarter and plant-based eligibility. For each option the notes say whether it embeds in Node.

## 1. DMN and FEEL: decision tables, hit policies, DRDs, BKMs; strengths and weak spots

### Takeaway
DMN is the only vendor-neutral standard for decision tables. Its hit policies (UNIQUE, ANY, FIRST, RULE ORDER, COLLECT with SUM/MIN/MAX/COUNT, plus PRIORITY and OUTPUT ORDER in the spec) map well onto HR lookups such as "entitlement by employee type × plant". The spec is weakest on temporal semantics, error handling and built-in testing. It has no native "valid from/to" for rules, and the spec process is slow (1.6 in beta from Sept 2024; 1.7 and 1.8 issue lists already open).

### Cited Findings
- **Versions.** OMG lists DMN 1.6 Beta 1 dated September 2024. The page says the formal version is the one to follow for compliance — [OMG DMN 1.6 Beta1](https://www.omg.org/spec/DMN/1.6/Beta1). OMG also runs an issue task force for a 1.7 revision and a "DMN18" task force — [OMG DMN RTF list](https://issues.omg.org/issues/lists/dmn-rtf?view=ALL), [OMG DMN18 task force](https://issues.omg.org/issues/task-force/DMN18).
- **DMN 1.6 adds B-FEEL**, a "business" variant of FEEL with the same grammar but different semantics. Several built-ins return 0, an empty collection or a zero-length duration where FEEL returns null. FEEL stays the default. IBM BAMOE 9.3.0 (article dated Sept 2025) ships DMN 1.6 support — [IBM Community: BAMOE DMN 1.6](https://community.ibm.com/community/user/blogs/yeser-amer/2025/09/17/bamoe-dmn-16).
- **Open FEEL requests** (targeting 1.6b1 and later): an `insert after()` function, trim-whitespace, `random()`/`uuid()`, date formatting, and a non-regex `replace()`. These show gaps in FEEL's string and date utilities — [OMG DMN issues](https://issues.omg.org/issues/spec/DMN).
- **Hit policies as implemented by Camunda:**
  - The default is UNIQUE. Supported: UNIQUE, ANY, FIRST, RULE ORDER, COLLECT.
  - UNIQUE: at most one rule may match. If more than one matches, the table is invalid, evaluation fails and an incident is raised. "Unique does not select the first matching rule."
  - ANY: several rules may match, but all must give the same output.
  - FIRST: the output of the first satisfied rule.
  - RULE ORDER: all matches, in table order.
  - COLLECT: all matches in arbitrary order. The optional aggregators SUM, MIN, MAX and COUNT produce one value and allow only one output column.
  - [Camunda docs: hit policy](https://docs.camunda.io/docs/components/modeler/dmn/decision-table-hit-policy/)
- **Spec issues on temporal semantics** (snapshot from the OMG tracker):
  - Temporal precision is stated as seconds in some places and milliseconds in others.
  - Date equality takes the time zone into account, but `<` and `>` do not. One contributor says this "causes many problems".
  - Support for partial temporal values was deferred.
  - Error handling for decision tables and boxed expressions is not defined.
  - Putting test cases inside the decision model was deferred.
  - [OMG DMN 1.2 issues](https://issues.omg.org/issues/spec/DMN/1.2); [OMG fixed/closed issues](https://issues.omg.org/issues/spec/DMN/fixed)
- **FEEL dates are local with no time zone** in Red Hat's DMN implementation docs (older, RHDM 7.1) — [Red Hat DMN docs 7.1](https://docs.redhat.com/en/documentation/red_hat_decision_manager/7.1/html/designing_a_decision_service_using_dmn_models/dmn-con_dmn-models).
- **Effective dating has no native DMN construct.**
  - On the Camunda forum, a user who wanted a rule change to apply after three months was told to rely on deployment versioning: deploy the new model at the right time, or schedule the deployment from outside the engine — [Camunda forum: DMN rules based on effective date](https://forum.camunda.io/t/camunda-dmn-rules-based-on-effective-date/39130).
  - A KIE community post models effective and expiry dates as a separate decision node that compares against `today()`. It recommends passing the reference date in as an input so edge cases can be tested without changing the clock — [KIE/BPI: Handling Effective Date and Expiry Date with DMN](https://www.businessprocessincubator.com/?p=167851).

### Inferences
- For One App's HR rules, DMN decision tables fit well for:
  - entitlement lookups: employee type × grade × plant → days. Use UNIQUE so overlaps are caught as errors.
  - eligibility: COLLECT or RULE ORDER to list every reason for ineligibility.
  - caps: a single-output table, or COLLECT with MIN.
- DMN fits less well for stateful or aggregate rules such as "overtime used so far this quarter ≤ cap". The engine cannot fetch history, so the caller must precompute aggregates and pass them in as inputs.
- Effective dating has to be designed by the integrator, in one of two ways:
  - an `asOfDate` input column, which keeps every period's rows in the same table, or
  - model versions selected by date outside the engine.
- UNIQUE's fail-on-overlap behaviour acts as a built-in conflict detector at run time, but only for inputs that actually occur. It is not static analysis of the table.

### Gaps
- I could not fetch the OMG DMN landing page (HTTP 403), so I could not confirm whether DMN 1.6 has been formally adopted, or the formal date of DMN 1.5.
- I did not fetch the spec text for PRIORITY (P) and OUTPUT ORDER (O). In the spec, P picks the match whose output has the highest priority by the output's allowed-values order, and O returns all matches sorted by that priority. This comes from general knowledge, not verified this session. Camunda's docs list neither as supported.
- Decision requirement diagrams (DRDs) and business knowledge models (BKMs) were not researched with a fetched source. In outline: a DRD is a graph of decisions, input data and knowledge sources; a BKM is a reusable parameterised function, such as a table, invoked from decisions.
- I found no authoritative source on DMN's explanation model. The spec does not define a standard trace format; traces are vendor-specific (see section 8).

## 2. Drools / Apache KIE / Kogito / Red Hat Decision Manager

### Takeaway
Drools is now Apache KIE, still in the Apache Incubator. Releases so far: 10.0.0 (Dec 2024), 10.1.0 (Jul 2025), 10.2.0 (Apr 2026). Kogito and KIE Tools supersede Business Central and KIE Server. Red Hat has handed its Drools-based products to IBM: RHPAM/RHDM 7.13 is the last Red Hat version, and the path forward is IBM BAMOE. Drools is JVM-only. A Node app would call it over HTTP.

### Cited Findings
- **Timeline** [Apache KIE history](https://kie.apache.org/about/history):
  - Drools started in 2001.
  - KIE became the umbrella name with Drools/jBPM 6. Guvnor became KIE Workbench and then Business Central; KIE Server handled execution.
  - Kogito was announced in 2019 as a cloud-native continuation.
  - IBM joined the community in July 2022.
  - KIE entered the Apache Incubator in January 2023, with repos moving to `incubator-kie-*`.
  - The last kiegroup feature release was 8.44.0.Final in September 2023.
  - Apache releases: 10.0.0 in December 2024, 10.1.0 in July 2025, 10.2.0 in April 2026. 10.2.0 completed the move to next-generation editors and Apache-compliant dependencies.
  - The page says Apache KIE is still "undergoing incubation".
  - "Kogito and KIE Tools supersede" Business Central and KIE Server.
- **10.1.0** was the first follow-up release after 10.0. A mailing-list thread reports "breaking behavior in drools 10.1.0" — [KIE 10.1.0 release blog](https://kie.apache.org/blog/kie_10_1_0_release/); [kogito-development: Breaking behavior in drools 10.1.0](https://groups.google.com/g/kogito-development/c/-l1_eosqoYI/m/kvDsK9urAgAJ).
- **Red Hat to IBM.**
  - Red Hat is transferring Process Automation Manager and Decision Manager to IBM, and "Red Hat PAM/DM V7.13 will be the last product version released by Red Hat". The FAQ is dated around March 2023 — [Red Hat directional update](https://access.redhat.com/node/6968468).
  - RHDM 7.13 container images are deprecated in favour of the unified RHPAM images — [RHDM 7.13 release notes](https://access.redhat.com/documentation/en-us/red_hat_decision_manager/7.13/html-single/release_notes_for_red_hat_decision_manager_7.13/index).
  - IBM documents migrating from RHPAM/RHDM 7.x to IBM Business Automation Manager Open Editions (BAMOE) 8.0 — [IBM support: migration to BAMOE](https://www.ibm.com/support/pages/node/6830111).
  - In 7.13, high-availability event-driven decisioning (CEP) is deprecated and OptaPlanner 7 is deprecated — [RHDM 7.13 deprecated components](https://docs.redhat.com/fr/documentation/red_hat_decision_manager/7.13/html/release_notes_for_red_hat_decision_manager_7.13/rn-deprecated-issues-ref).
- **Phreak** is the Drools rule algorithm, evolved from Rete.
  - Red Hat's docs call Rete "eager and data oriented" and Phreak "lazy and goal oriented".
  - Insert, update and delete actions are queued, and a heuristic picks the next rule to evaluate.
  - Red Hat claims Phreak is more scalable than Rete/ReteOO and faster in large systems.
  - [RHDM 7.13: Phreak algorithm](https://docs.redhat.com/en/documentation/red_hat_decision_manager/7.13/html/developing_decision_services_in_red_hat_decision_manager/phreak-algorithm-con_decision-engine)
- **Spreadsheet decision tables at scale** (2021, single author, indicative only): a 100k-row XLS decision table benchmark [DZone, 2021](https://dzone.com/articles/how-to-handle-100k-rows-decision-table-in-drools-1).

  | Setup | Warm-up | Execution | Compile |
  |---|---|---|---|
  | Rule Template + XLS | 99 s | 9,500 ms | ~1.5 min |
  | Precompiled rules | 21 s | 8,500 ms | 15 min |
  | Rows loaded as facts | ~8 s | ~100 ms | 9 s |

  The author recommends loading table rows as data rather than generating one rule per row.

### Inferences
- Drools offers DRL (production rules with forward chaining), DMN (decision tables and FEEL) and XLS/XLSX spreadsheet decision tables that compile to DRL.
- For One App, Drools would mean running a JVM sidecar: Kogito/Quarkus or Spring Boot exposing REST. The BFF would call it through a port and adapter. That adds a second runtime and toolchain to a pure-TypeScript repo.
- Governance tooling is in flux. Business Central, the classic web authoring and governance UI, is superseded, and the next-generation KIE Tools editors are still settling: breaking changes in 10.1, and 10.2 is described as finishing the editor transition. For a prototype this is a risk to stability, not a blocker.
- The DZone numbers show a general BRMS lesson: thousands of near-identical rows are better held as data, a lookup table, than compiled into thousands of rules.

### Gaps
- I could not find the exact end-of-maintenance date for RHDM/RHPAM 7.13. Red Hat's "Release maintenance plan for RHDM 7.x and RHPAM 7.x" page was not retrieved.
- I found no official Phreak latency or memory figures, such as rules per GB or µs per evaluation.
- I did not confirm whether Kogito generates REST endpoints per DMN model in 10.x. It did in earlier Kogito releases, from general knowledge.
- I did not research non-JVM options for Drools, such as GraalVM native images or WASM. As far as I found, none exist for Node.

## 3. Camunda DMN (Camunda 7 vs 8, licensing)

### Takeaway
Camunda 7 Community Edition reached end of life in October 2025. The last release, 7.24 on 14 Oct 2025, gets no further security patches. Enterprise support runs to April 2030. Since 8.6 (8 Oct 2024), Camunda 8 Self-Managed needs a paid licence for production. For a Node shop, Camunda's DMN engines are JVM/Scala. The JavaScript DMN pieces in that ecosystem (bpmn.io's `dmn-js` modeller, and the community `feelin` FEEL interpreter) are modelling or expression libraries, not a full engine.

### Cited Findings
- **Camunda 7 CE**: end of life in October 2025, with the final feature release v7.24 on 14 Oct 2025 and no further releases, including security patches. Camunda 7 Enterprise support was extended to April 2030 (announced Feb 2025, updated July 2025) — [Camunda blog: C7 Enterprise EoL extension](https://camunda.com/blog/2025/02/camunda-7-enterprise-end-of-life-extension/); [Camunda forum: C7 CE EoL](https://forum.camunda.io/t/important-update-camunda-7-community-edition-end-of-life-announced/50921).
- **Camunda 8 Self-Managed licence change** [Camunda blog, Apr 2024](https://camunda.com/blog/2024/04/licensing-update-camunda-8-self-managed/):
  - 8.6, released 8 Oct 2024, was the first version under the new model. 8.5 (9 Apr 2024) was the last under the old terms.
  - "The new license will require a production license from Camunda to use the software in production environments."
  - Zeebe, Operate, Tasklist, Optimize, Identity and Camunda Connectors are free for development only.
  - Web Modeler is free for up to 5 users.
  - "You remain in good standing if you are running Zeebe 8.5 or below in production without a commercial license."
  - Licences are free for non-profits, academia and personal use, and a starter plan costs from €99/month.
  - The "everything else" row (bpmn.io, Desktop Modeler, clients) is marked "no changes". DMN and FEEL-scala are not named.

### Inferences
- Using Camunda only for DMN in One App would mean one of:
  - embedding the C7 Java DMN engine, now unpatched for CE;
  - running Camunda 8 (a licensed cluster for production) just for decisions;
  - running the FEEL-scala/DMN-scala engine as a JVM sidecar.
  All three are heavy for a TypeScript BFF.
- The bpmn.io `dmn-js` modeller (JS) could still serve as a DMN table editor in Studio, paired with a JS evaluator (see section 5).

### Gaps
- I did not confirm the current licence of the standalone Camunda DMN engine (`camunda-engine-dmn`) or FEEL-scala. They were Apache 2.0 historically, but I have no 2026 source. I also did not confirm whether Camunda 8's decision evaluation can be licensed separately from the full stack.

## 4. IBM Operational Decision Manager (ODM)

### Takeaway
ODM is the reference for heavyweight BRMS governance. Decision Center offers business authoring with releases, change activities and validation activities that move through approval states, plus custom branches. Rule Execution Server executes rules and records traces. Pricing is per PVU for software and per decision/artifact or per instance for SaaS, with no public list prices. Decision Warehouse, the classic trace store, was deprecated in V9.0.0, and users report its database growing until disks fill.

### Cited Findings
- **Decision governance framework.**
  - Decision Center has a predefined release workflow built on change activities and validation activities. Each release starts from an existing release. Each change activity is created from a release and merged back once approved.
  - States include In Progress, Ready for Approval, Complete and Canceled. Teams can use regular branches instead for a custom process.
  - Deleting a branch deletes its dependent branches. Release branches can be copied in the Business console, and any branch through the REST API.
  - [IBM ODM: managing changes with the decision governance framework](https://www.ibm.com/support/knowledgecenter/en/SS7J8H/com.ibm.odm.dcenter.bu.bconsole/mng_changes/con_cmg_basics.html); [IBM ODM: what are branches](https://www.ibm.com/support/knowledgecenter/en/SS7J8H/com.ibm.odm.dcenter.bu.bconsole/mng_changes/con_bc_crp_branches.html)
- **Effective and expiration dates** exist as rule-artifact properties in ODM. An APAR reports that removing them in Rule Designer and republishing did not propagate to Decision Center, a sync bug between developer and business tooling — [IBM APAR RS03301](https://www.ibm.com/support/pages/apar/RS03301).
- **Execution trace.** Ruleset monitoring options can record execution date, duration and lists of rules fired or not fired — [IBM ODM: setting ruleset monitoring options](https://www.ibm.com/support/knowledgecenter/SSQP76_8.8.1/com.ibm.odm.dserver.rules.res.console/topics/tsk_rescons_rulst_exec_options.html).
- **Decision Warehouse** was deprecated in V9.0.0, per the 9.5.0 documentation — [IBM ODM 9.5.0: monitoring tutorial](https://www.ibm.com/docs/SSQP76_9.5.0/com.ibm.odm.dserver.rules.tutorials/tut_gs_topics/tut_dserver_gs_monitor_lsn.html). A community thread is titled "ODM Decision Warehouse database is growing so large the DB server running out of disk space" — [IBM Community thread](https://community.ibm.com/community/user/discussion/odm-decision-warehouse-database-is-growing-so-large-the-db-server-running-out-of-disk-space-please-advise).
- **Pricing model** (no figures published; "Prices shown are indicative") [IBM ODM pricing page](https://www.ibm.com/products/operational-decision-manager/pricing). All editions include decisions as web services and 24x7 support. A 30-day trial exists.

  | Edition | Licensing | Charging metric |
  |---|---|---|
  | ODM server | Perpetual or monthly rental | Per PVU |
  | ODM server express | Perpetual or monthly rental | Per PVU, limited number |
  | ODM for z/OS | Perpetual or monthly rental | Per VU (Java/COBOL/PL/I/CICS/IMS) |
  | ODM on Cloud | Monthly subscription | Per decision and artifacts |
  | ODM on Cloud express | Monthly subscription | Per instance |

- Gartner's review page describes ODM subscription pricing based on decision servers, usage volume or deployment type — [Gartner Peer Insights: ODM](https://www.gartner.com/reviews/market/data-and-analytics/vendor/ibm/product/ibm-operational-decision-manager-odm).

### Inferences
- ODM's governance model is the most complete reference design for "who changes a rule and who approves it". One App can copy its shape without buying the product: release → change activity → validation → approval → deploy.
- ODM is Java/JEE (and z/OS). From Node it would be a remote decision service over REST. For a personal prototype it is out of scope on cost and weight. It matters only as a benchmark for enterprise expectations at a large Indian manufacturer, where it may already be in use.
- The Decision Warehouse experience is a warning: storing full traces for every decision needs retention limits from day one.

### Gaps
- No public ODM price points were found, whether per PVU, per decision or per month.
- I did not confirm how ODM's runtime chooses rules by effective/expiration date (for example, a ruleflow runtime filter or ruleset parameter). The properties exist (APAR above), but the selection mechanism was not sourced.
- The current ODM version name and the replacement for Decision Warehouse after 9.0 were not confirmed. 9.5.0 documentation exists.

## 5. GoRules (Zen engine, JDM) and lightweight JSON rule engines for Node

### Takeaway
GoRules Zen is the strongest Node-embeddable decision-table engine found:
- Rust core with a NAPI-RS Node binding plus WASM, MIT licence, JSON Decision Model (JDM).
- About 91k evaluations/s on one core across 74 benchmarks; decision tables alone above 100k/s.
- A paid cloud BRMS editor ($0 / $167 / $500 a month, Enterprise custom) where release workflows and approvals are Enterprise-only.

Pure-JS alternatives:
- `json-rules-engine` (ISC, about 17 KB gzipped, about 3.2k stars) is boolean condition trees with events, not decision tables.
- `feelin` plus `dmn-eval-js`/`dmn-evaluator` give partial DMN in JS.
- InRule's irJS compiles commercially authored rules to one JS file.

### Cited Findings
- **Zen engine** [GitHub gorules/zen](https://github.com/gorules/zen):
  - MIT licence. Decisions are stored as "portable JSON" (JDM).
  - Node types: decision table, switch, expression, function (JavaScript) and reusable sub-decision.
  - Decision tables default to first-match, with a collect option per column.
  - Expression language: ZEN Expression Language, not FEEL.
  - Bindings: Rust `zen-engine`, Node `@gorules/zen-engine`, Python `zen-engine`, Go `zen-go`, Java/Kotlin `io.gorules:zen-engine`, .NET `GoRules.ZenEngine`, Swift and Android via UniFFI.
  - About 2.2k stars. Version 2.0 is "the first stable release of the new engine line".
  - Loading is left to the app (file, DB, service) through configurable loaders. Decisions are parsed and compiled once at load, and batch evaluation is supported.
  - The open-source README does not document a trace option. The GoRules platform claims a "replayable trace" with every answer.
- **The Node package ships prebuilt binaries** for Linux (gnu and musl), macOS, Windows and WASM (WASI). No Rust toolchain is needed — [npm README @gorules/zen-engine](https://unpkg.com/@gorules/zen-engine@2.1.12/README.md).
- **Performance (vendor benchmark)** [GoRules docs: performance](https://docs.gorules.io/developers/overview/performance):
  - Average 91,000 evaluations/s across 74 real-world decision benchmarks, single core, MacBook Pro M3.
  - Pure evaluation only, excluding I/O, network and decision loading.
  - Examples: fraud detection 191K/s, FX pricing 184K/s, commission 148K/s, loan approval 45K/s, complex company analysis 4K/s.
  - Decision tables and expressions alone reach 150K+/s. Function (JS) nodes run at 3–50K/s because of JS runtime overhead.
  - "A simple lookup table runs 50x faster than a complex multi-stage graph with custom functions."
  - Node binding overhead is rated "Low — near-native, minimal serialization overhead". The JVM binding is rated "High".
  - Advice: precompile with `ZenDecisionContent`, create one engine at startup, batch evaluations.
  - No memory or cold-start figures are given.
- **Competitor claim** (vendor-run, treat with caution): Ordo claims 573 ns against Zen's 4,200 ns per evaluation — [Ordo benchmarks](https://ordo-engine.github.io/Ordo/docs/en/reference/benchmarks).
- **GoRules cloud BRMS pricing** [GoRules pricing](https://gorules.io/pricing):

  | Plan | Price | Users | Environments | Includes |
  |---|---|---|---|---|
  | Free | $0 | 2 | none | Unlimited SDK evaluations, change requests, GitSync |
  | Pro | $167/month or $2,000/year | 5 | 1 | |
  | Business | $500/month or $6,000/year | 20 | 2 | Audit logs, SOC 2 Type II report, enforced reviews before merging to main |
  | Enterprise | Custom | Custom | Custom | Global roles, webhooks, SSO (OIDC), enforced approval before release deployment |

  The comparison table marks "release workflow" and "compare releases" as unavailable on Free, Pro and Business. The page's bullets and table disagree on project and model limits.
- **json-rules-engine** [GitHub CacheControl/json-rules-engine](https://github.com/CacheControl/json-rules-engine):
  - Rules are JSON with nested `all`/`any` condition groups over facts. Facts can be static or computed by async functions, and results are cached in an "almanac".
  - Operators include `equal`, `greaterThanInclusive`, `in`, `contains`. A `path` option selects nested properties.
  - Rules fire events with `type` and `params`, and have priorities.
  - Runs in Node and the browser without `eval()`. About 17 KB gzipped, ISC licence, about 3.2k stars, 61 open issues.
  - The README mentions explanation only through `DEBUG=json-rules-engine` logging.
- **feelin**: a DMN FEEL parser and interpreter in JavaScript, with `evaluate` and `unaryTest`, MIT licence, TypeScript support — [feelin README](https://cdn.jsdelivr.net/npm/feelin@6.2.0/README.md).
- **dmn-eval-js**: DMN decision tables in JS, limited to hit policies FIRST, UNIQUE, RULE ORDER and COLLECT without aggregation, and to S-FEEL — [GitHub HBTGmbH/dmn-eval-js](https://github.com/HBTGmbH/dmn-eval-js). **dmn-evaluator** forks that logic, uses feelin as the FEEL interpreter and lists DMN 1.3 support — [npm dmn-evaluator](https://www.npmjs.com/package/dmn-evaluator).
- **InRule for JavaScript (irJS)** [InRule docs: getting started](https://docs.inrule.com/docs/inrule-for-javascript-getting-started); [InRule docs: supported features](https://docs.inrule.com/docs/supported-inrule-features):
  - The irDistribution service packages rules authored in irAuthor, together with the engine and SDK, into one minified JS file that you `require` in Node.
  - ES5-compatible. Only "Explicit Rule Sets" are supported.
  - Decimals use JS `Number`, not .NET `System.Decimal`, so precision differs.

### Inferences
- **Node/TypeScript embeddability:**

  | Option | Embeds in Node? |
  |---|---|
  | GoRules Zen | Yes, native, in process |
  | json-rules-engine | Yes, pure JS |
  | feelin + dmn-evaluator | Yes, pure JS, partial DMN |
  | InRule irJS | Yes, commercial, compiled bundle |
  | Drools/Kogito, Camunda DMN, ODM, FICO Blaze, Pega | No: remote service or JVM sidecar |

- **On React Native**, GoRules has Swift and Android bindings but the Node package is NAPI. Pure-JS engines (json-rules-engine, feelin) would run in Hermes without native modules. This matters only if rules ever need to run on-device. One App's rule that clients call only the Experience API argues against that anyway.
- **For One App's volumes**, any of these is fast enough. Even 4K evaluations/s on one core is far above a single plant's request rate. The choice should turn on authoring, versioning and explanation, not throughput.
- **JDM is a vendor format.** Portability between DMN tools is lost, but the format is plain JSON that can be versioned in git, which suits One App's "config not code" principle.

### Gaps
- I did not verify from the README whether Zen's open-source engine returns a per-node trace when called with a trace option (for example `{ trace: true }`). From general knowledge it does; check before relying on it.
- I did not verify whether newer json-rules-engine versions return per-condition outcomes (`results` and `failureResults` with condition `result` flags). From general knowledge they do; the fetched page did not show it.
- No independent (non-vendor) benchmarks of Zen against json-rules-engine were found. No memory or cold-start numbers were found for any Node engine.
- The licence and price of GoRules' self-hosted BRMS were not shown on the pricing page.

## 6. Other products in practice (FICO Blaze Advisor, Pega, InRule, Decisions.com, ServiceNow Decision Builder)

### Takeaway
Enterprise suites embed decision tables inside larger platforms. The most HR-relevant is ServiceNow Decision Builder: HR Service Delivery already uses its decision tables, with inputs, conditions and answers drawn from any table. Pega has native date "circumstancing" (as-of-date rule variants). These products are bought as platforms, not embedded in a Node app.

### Cited Findings
- **ServiceNow Decision Builder**:
  - A decision table record holds inputs, conditions (`sys_decision_question`) and answers (`sys_decision_multi_result_element`). Answers can come from any table. There is a server-side `DecisionTableAPI` — [ServiceNow docs: Decision Tables](https://www.servicenow.com/docs/r/yokohama/application-development/decision-tables/decision-table.html); [DecisionTableAPI](https://www.servicenow.com/docs/r/de-DE/api-reference/server-api-reference/DecisionTableAPI.html).
  - If a decision table has a default answer, the Flow "Otherwise" branch never runs — [ServiceNow docs: Make a decision flow logic](https://www.servicenow.com/docs/r/washingtondc/build-workflows/flow-logic-make-decision.html).
  - An HRSD forum thread reports the default-answer option missing from the UI. The suggested workaround is to set the flag directly in `sys_decision_question` (community advice) — [ServiceNow HRSD forum](https://www.servicenow.com/community/hrsd-forum/decision-tables-decision-builder-default-answer-option-not/m-p/2428547).
- **Pega circumstancing**:
  - A base rule plus variants. If no variant matches, the base rule runs.
  - An "as-of date" variant uses the system date, effective after a date or within a range. A "date property" variant compares a case field such as `pxCreateDate`.
  - Base rules can be flagged and rules withdrawn to override resolution.
  - [Pega Academy: circumstance rules](https://academy.pega.com/topic/circumstance-rules/v5)
  - Pega's older documentation (v6.3 SP1) describes time-qualified rules: the runtime finds all rules whose interval includes the current date/time, then ranks them — [Pega help v6.3: time-qualified rule](https://community.pega.com/sites/pdn.pega.com/files/help_v63sp1/Content/definitions/t/timequalifiedrule.htm).
  - An older forum report (upgrade from 6.3 to 7.3) found date-property circumstancing on decision tables working only with the primary page — [Pega support forum](https://support.pega.com/node/405456).
- **FICO** blogs argue that business users don't want to "maintain rules" any more than they want to "write code" — [FICO blog: secret of business user rule maintenance](https://www.fico.com/blogs/secret-business-user-rule-maintenance).
- **InRule**: see section 5 (irJS for JavaScript).

### Inferences
- If the manufacturer already runs ServiceNow HRSD, Decision Builder tables may already hold some HR routing and eligibility rules. One App would then read outcomes through an adapter rather than duplicate them. This fits the "BFF calls only ports" rule.
- Pega's as-of-date circumstancing is the clearest product precedent for effective-dated variants of the same rule. Its "base rule plus dated variant" shape is worth copying.

### Gaps
- No concrete facts were gathered on FICO Blaze Advisor (current product status, pricing, authoring model) or Decisions.com. I found no reliable sources within the call budget. Pricing for Pega, InRule and ServiceNow decisioning was not researched.

## 7. Effective dating and versioning (valid from/to, ruleset versions, rollback, as-of evaluation)

### Takeaway
Products split into two camps:
- **Native effective dating:** properties on each rule or table, with run-time selection by request date. Examples: Pega, Corticon, OpenL Tablets, TIBCO, Oracle Rules, and ODM rule properties.
- **Deployment-time versioning:** DMN engines such as Camunda and Kogito. Here "effective from" means deploy at the right moment or model the date as an input.

Rollback is generally "redeploy a previous release". It is cleanest where releases are immutable snapshots: ODM releases, GoRules releases (Enterprise tier), or git.

### Cited Findings
- **Corticon** executes decision services "according to the preferred version or the date of the request". The Version and Effective/Expiration Date parameters are processed during invocation — [Progress Corticon: versioning and effective dating](https://docs.progress.com/bundle/corticon-deployment/page/Decision-Service-versioning-and-effective-dating.html).
- **OpenL Tablets**: tables carry effective and expiration date properties. When several same-named tables differ by dimension properties, the runtime context selects the right one, and `$properties` exposes the chosen version's effective date — [OpenL Tablets: rule versioning](https://openl-tablets.github.io/openl-tablets/user-guides/reference-guide/02-working-with-openl-tables/04-table-properties/05-rule-versioning).
- **TIBCO BusinessEvents Decision Manager** tables have optional Effective and Expiration Dates. After expiry the table is no longer valid at run time — [TIBCO docs: decision table properties](https://docs.tibco.com/pub/businessevents-decisionmanager/5.4.1/doc/html/GUID-2E49845B-101E-42C8-AC85-67BA2BA06175.html).
- **Oracle Rules** API exposes `getEffectiveStartDate()` and `getEffectiveEndDate()` per rule, returning null when unbounded — [Oracle Rules API](https://docs.oracle.com/cd/E84527_01/bpm/rules-api-ref/oracle/rules/rl/Rule.html).
- **Pega**: as-of-date and date-property circumstancing (section 6) — [Pega Academy](https://academy.pega.com/topic/circumstance-rules/v5).
- **ODM**: effective and expiration date properties on rule artifacts — [IBM APAR RS03301](https://www.ibm.com/support/pages/apar/RS03301). Releases and change activities are governed snapshots — [IBM ODM governance](https://www.ibm.com/support/knowledgecenter/en/SS7J8H/com.ibm.odm.dcenter.bu.bconsole/mng_changes/con_cmg_basics.html).
- **DMN (Camunda, KIE)**: no native validity window. Use deployment timing, or a date input compared against `today()` or a passed reference date — [Camunda forum](https://forum.camunda.io/t/camunda-dmn-rules-based-on-effective-date/39130); [KIE/BPI blog](https://www.businessprocessincubator.com/?p=167851).
- **GoRules**: version control (branches, commits, history) plus GitSync. Release workflows and enforced approval before release are Enterprise-only — [GoRules pricing](https://gorules.io/pricing).

### Inferences
- **For HR rules, two dates matter and products blur them:**
  - the *as-of date of the fact*: which leave policy applied on the leave's start date;
  - the *deployment date of the rule set*: which version of the engine logic was live.

  An auditable design stores the rule-set version ID with every decision and evaluates using an explicit `asOfDate` input. It never relies on the server clock (`today()`), which the KIE post also implies for testability.
- **Recommended shape for One App:** each rule or table carries `validFrom` and `validTo`. Releases are immutable, content-hashed snapshots kept in git or the database. Rollback means pointing "active release" back to an earlier snapshot. Validity windows for the same key must not overlap, checked at publish time, much as UNIQUE catches overlaps at evaluation time.

### Gaps
- I found no source on how ODM or Pega handle overlapping or gapped validity windows, such as precedence or errors. The Corticon page's subtopics on default behaviour with no version or no timestamp were not included in the fetched content.

## 8. Explanation and traceability (can a business user see why?)

### Takeaway
All serious engines can trace which rules fired. But traces are vendor-specific, developer-oriented and costly to store. No standard DMN trace format was found. Turning a trace into "you get 12 days because you are a permanent employee at the Manesar plant" is still application work.

### Cited Findings
- **ODM**: ruleset monitoring records execution date, duration and lists of rules fired and not fired — [IBM ODM monitoring options](https://www.ibm.com/support/knowledgecenter/SSQP76_8.8.1/com.ibm.odm.dserver.rules.res.console/topics/tsk_rescons_rulst_exec_options.html). Decision Warehouse, the trace store, was deprecated in V9.0.0 — [IBM ODM 9.5.0 docs](https://www.ibm.com/docs/SSQP76_9.5.0/com.ibm.odm.dserver.rules.tutorials/tut_gs_topics/tut_dserver_gs_monitor_lsn.html). A user reports trace storage filling the database server's disk — [IBM Community thread](https://community.ibm.com/community/user/discussion/odm-decision-warehouse-database-is-growing-so-large-the-db-server-running-out-of-disk-space-please-advise). Another user asks how to return all fired rules in the decision service response, which suggests this is not the default — [IBM Community: return rules fired](https://community.ibm.com/community/user/discussion/odm-how-to-get-all-rules-fired-and-return-them-on-response-of-decision-service).
- **GoRules** platform: "replayable trace" with every answer. The open-source README does not document it — [GitHub gorules/zen](https://github.com/gorules/zen).
- **json-rules-engine**: debug logging via `DEBUG=json-rules-engine`. Events carry `params` that can hold reason codes — [GitHub json-rules-engine](https://github.com/CacheControl/json-rules-engine).
- **Fowler (2009)**: implicit program flow makes behaviour hard to follow, and chaining "is hard to reason about and debug" — [Fowler: RulesEngine](https://www.martinfowler.com/bliki/RulesEngine.html).

### Inferences
- **Explanation is easiest with single-pass decision tables** (no chaining): matched row ID, input values and output form a complete, human-readable explanation. That is a strong reason to prefer DMN/JDM-style tables over Rete/DRL forward chaining for HR policies.
- **For One App:** return a `reasons[]` array from the adapter, holding row or rule IDs plus a curated message key from the rule metadata. Telemetry must carry IDs only, never names or amounts, as `@one/telemetry` requires. Store a compact trace (inputs hash, release ID, matched row IDs) with a retention limit, not full engine traces.

### Gaps
- I found no source showing a business-user-facing explanation UI in any BRMS, as opposed to a developer trace viewer. I did not find whether DMN 1.6 or 1.7 adds any standard for traces.

## 9. Scale: latency, rule counts, memory, cold start, multi-tenancy

### Takeaway
For table-style decisions, evaluation cost is micro- to milliseconds. GoRules reports 91k/s average and 150k+/s for tables alone on one M3 core. Scale problems in BRMS come from compiling huge rule sets (a 100k-row XLS took 1.5–15 min to compile in Drools in 2021), from trace storage, and from JVM warm-up, not from evaluation.

### Cited Findings
- **GoRules Zen**: 91k evaluations/s average; tables and expressions 150k+/s; JS function nodes 3–50k/s; Node binding overhead "low"; one engine per process and precompiled decisions recommended — [GoRules performance](https://docs.gorules.io/developers/overview/performance).
- **Drools with a 100k-row XLS decision table (2021)**: warm-up 21–99 s, compile 1.5–15 min, execution 8.5–9.5 s. Loading rows as facts cut this to about 8 s warm-up, 100 ms execution and 9 s compile — [DZone, 2021](https://dzone.com/articles/how-to-handle-100k-rows-decision-table-in-drools-1).
- **Phreak** is claimed faster than Rete for large systems because it evaluates lazily — [Red Hat docs, Phreak](https://docs.redhat.com/en/documentation/red_hat_decision_manager/7.13/html/developing_decision_services_in_red_hat_decision_manager/phreak-algorithm-con_decision-engine).
- **Fowler (2009)**: "a rule base large enough to need sophisticated algorithms for performance is probably too large to understand" (paraphrase of his advice) — [Fowler: RulesEngine](https://www.martinfowler.com/bliki/RulesEngine.html).
- **Drools practitioner heuristic**: if the rules fit in less than a page of pseudocode with fewer than two nested if-thens, you may not need a rule engine — [Mastering JBoss Drools 6, "When not to use a rule engine"](https://www.oreilly.com/library/view/mastering-jboss-drools/9781783288625/ch01s04.html).

### Inferences
- **Size for One App:** HR policy for one large manufacturer is likely tens to low hundreds of tables and a few thousand rows (employee types × grades × plants × leave types). This is orders of magnitude below where engine performance matters.
- **Multi-tenancy:** the "company is config" principle suggests one engine instance with decisions keyed by tenant and release (for example `tenant/plant/decision@release`), loaded via the engine's loader and cached in memory. Zen's loader model supports this pattern. No product-specific multi-tenant documentation was gathered.

### Gaps
- I found no reliable figures for: memory per rule or table for any engine; cold-start time for the Zen Node binding or Kogito native images; ODM latency or throughput; or vendor-documented multi-tenant deployment patterns.

## 10. Failure modes and critiques

### Takeaway
The best-documented critique is that "business users will author rules" rarely holds (Fowler 2009; FICO; Forrester). Developers end up owning a second codebase in a less capable language, with weaker testing, refactoring and diffing. Other recurring failures:
- rule sprawl and unintended interactions, especially with chaining;
- testing debt (DMN deferred in-model test cases);
- tool sync bugs between developer and business editors;
- trace storage blow-ups;
- vendor and platform churn (Red Hat to IBM, Camunda 7 CE EoL, Camunda 8 licence change, KIE editor rewrite).

### Cited Findings
- **Martin Fowler (bliki, 7 Jan 2009)** [Fowler: RulesEngine](https://www.martinfowler.com/bliki/RulesEngine.html):
  - On business users writing rules: "this can sound plausible but rarely works out in practice."
  - Teams find setup easy but maintenance hard, and small changes have wide unintended effects.
  - "Be very careful how you use chaining, often its best to organize your rules to limit or even eliminate chaining."
  - Test heavily with production data. Prefer a small domain-specific engine, and prototype both a product and a hand-built approach.
  - He notes his evidence is anecdotal.
- **FICO blog**: business users don't want to "maintain rules" any more than "write code" — [FICO blog](https://www.fico.com/blogs/secret-business-user-rule-maintenance).
- **"Why Johnny Still Can't Write Rules"** (BPM Institute; date not confirmed): exposing rules to business users is not enough — [BPM Institute](https://www.bpminstitute.org/resources/articles/why-johnny-still-cant-write-rules?pos=top).
- **Counterexample (older, date unconfirmed)**: InformationWeek reported that business users at LexisNexis created, modified and managed about 80% of rules, with IT handling the rest — [InformationWeek: Business Makes the Rules](https://www.informationweek.com/information-management/business-makes-the-rules).
- **Nick Malik (Microsoft, 2000s)**: keeping externalised rules in sync with code is costly — [MSDN archive: rules engines vs dependency injection](https://learn.microsoft.com/en-us/archive/blogs/nickmalik/perhaps-it-is-time-to-declare-victory-in-the-battle-of-rules-engines-vs-dependency-injection).
- **Common mistakes in business-rules solutions** (practitioner article) — [BRCommunity: Common Mistakes](https://brcommunity.com/articles.php?id=b778).
- **Tool sync bug**: ODM effective/expiration date changes made in Rule Designer did not propagate to Decision Center — [IBM APAR RS03301](https://www.ibm.com/support/pages/apar/RS03301).
- **Testing gaps in the standard**: including test cases in the DMN model was deferred, and decision-table error handling is undefined — [OMG DMN fixed/closed issues](https://issues.omg.org/issues/spec/DMN/fixed); [OMG DMN issues](https://issues.omg.org/issues/spec/DMN).
- **Platform churn**:
  - Camunda 7 CE gets no security patches after Oct 2025 — [Camunda blog](https://camunda.com/blog/2025/02/camunda-7-enterprise-end-of-life-extension/).
  - Camunda 8 needs a production licence from 8.6 — [Camunda blog](https://camunda.com/blog/2024/04/licensing-update-camunda-8-self-managed/).
  - RHDM/RHPAM moved to IBM — [Red Hat directional update](https://access.redhat.com/node/6968468).
  - Drools 10.1 had breaking behaviour — [kogito-development thread](https://groups.google.com/g/kogito-development/c/-l1_eosqoYI/m/kvDsK9urAgAJ).
- **Precision drift**: InRule's JS runtime uses `Number`, not `Decimal`, so results can differ from its .NET engine — [InRule supported features](https://docs.inrule.com/docs/supported-inrule-features).

### Inferences
- **Who authors in practice:**
  - HR policy owners can realistically *review and approve* tables (entitlement grids, notice periods) and edit cell values within a fixed table structure.
  - Developers or HR-tech analysts will own table structure, new inputs, aggregates (quarter-to-date overtime) and integration.
  - Design the Studio UI for "edit values, propose change, approve", not "author logic".
- **Testing:** treat each table like code. Golden test cases per table (input → expected output plus reason) run in CI (`npm run test -w @one/bff`). Add a publish-time overlap and gap check on validity windows and conditions, and a diff view between releases. None of this comes free with lightweight engines.
- **Avoiding a second codebase:** keep the engine for *lookups and thresholds*. Keep workflow, data fetching and aggregation in TypeScript adapters. Avoid forward chaining and JS "function" nodes inside the engine, which are also its slowest path in Zen.
- **Lock-in gradient, lowest to highest:** JSON in git with a small TypeScript evaluator → JDM (MIT engine, vendor format) → DMN (standard, but tool-specific extensions) → ODM, Pega or ServiceNow (platform-bound).

### Gaps
- I found no quantified studies (surveys or post-mortems with numbers) on BRMS project failure rates, rule-count growth over time, or the share of rules actually authored by business users, beyond the single LexisNexis anecdote. I found no HR-specific BRMS case studies (leave, overtime, notice periods) with concrete outcomes.
