# Approach 4: a custom domain decision service (typed question catalogue, versioned and effective-dated rules as data)

Scope: what public-sector Rules as Code work and in-house engines at tech companies show about building your own decision service rather than buying a BRMS. Research date 14 Dec 2026. Dates are given for older sources. "Our engine" means One App's phase 1 Policy Engine: 10 typed questions, 17 JSON rules with owner, priority and dated versions (from/until/when/gives/reason/approvedBy), tests that must pass before the rules load, fail-closed, embedded or served over HTTP.

## 1. Rules as Code: OpenFisca, Catala, Blawx, NSW, New Zealand, Canada and OECD OPSI. How do they handle "as at" dates, changes in the law, explanation, and tests against legal examples?

### Takeaway
The mature public-sector tools treat time as part of every rule. OpenFisca keys each parameter value by its start date and dates its formulas by name. Every computation runs for a period, and tests are YAML scenarios: a period, some inputs and the expected outputs. Catala goes further on correctness. It mirrors the "base case plus exceptions" shape of legal text, and it raises a run-time error when two rules apply with no priority between them, instead of picking one. Explanation is a headline feature of Blawx but a secondary one in OpenFisca. The OECD flags version governance and error correction as open problems.

### Cited findings
**OpenFisca: parameters, dates and periods**
- Parameters are YAML files in a country package. Dated values sit under `values`, keyed by the date each value starts, e.g. `1993-01-01: {value: 1000}`, `2010-01-01: {value: 1500, metadata: {reference: <law URL>}}`. The parameter is "undefined before 1993". The page says "the ordering of the dates has no effect". — [OpenFisca docs: Legislation parameters](https://openfisca.org/doc/coding-the-legislation/legislation_parameters.html)
- A value has no end-date field. The examples imply that a value holds until the next dated entry. Metadata includes `reference` (a legal citation, recommended "for every value" and allowed on each value) and `unit` (`currency`, `year`, `/1`). An `expected` key records a future value that is not yet confirmed. — [OpenFisca docs: Legislation parameters](https://openfisca.org/doc/coding-the-legislation/legislation_parameters.html)
- Formulas read parameters for the period being computed: `parameters(period).housing_benefit[zone]`. In Python, `parameters.benefits('2015-07-01')` returns the value in force on that date. Scales (`marginal_rate`, `marginal_amount`, `single_amount`) hold dated brackets. — [OpenFisca docs: Legislation parameters](https://openfisca.org/doc/coding-the-legislation/legislation_parameters.html)
- When a formula changes, the new version is added beside the old one with a date in its name: `formula_2017_01_01` (or `formula_2017`). An undated `formula` applies from `0001-01-01`. Each formula applies until a later one replaces it. If no formula applies on a date, the variable's default value is returned. A variable can be retired with `end = '2005-05-31'`, an inclusive date. — [OpenFisca docs: Legislation evolutions](https://openfisca.org/doc/coding-the-legislation/40_legislation_evolutions.html)
- A parameter is ended by adding `value: null` at its end date. Asking for it on or after that date raises `ParameterNotFoundError`. That is an explicit error rather than a silent default. The examples keep earlier values when adding new ones, so history is kept rather than overwritten. — [OpenFisca docs: Legislation evolutions](https://openfisca.org/doc/coding-the-legislation/40_legislation_evolutions.html)
- OpenFisca does not separate the date a value takes effect from the date the system learned it. Its parameter page has no "knowledge date" concept. — [OpenFisca docs: Legislation parameters](https://openfisca.org/doc/coding-the-legislation/legislation_parameters.html)

**OpenFisca: tests**
- The docs call YAML tests "the recommended way to write tests". Each formula should have at least one test, ideally with boundary values such as thresholds. A test has `name`, `period`, optional `description`/`keywords`, `absolute_error_margin` or `relative_error_margin`, `input`, `output` and optional `reforms`. Tests run with `openfisca test path/to/file.yaml`. Inputs can carry their own periods, e.g. `income: {2021: 49999}`. — [OpenFisca docs: Writing YAML tests](https://openfisca.org/doc/coding-the-legislation/writing_yaml_tests.html)
- The docs do not formally link a test to a legal article. Test names describe concrete cases ("single person with a given salary"). — [OpenFisca docs: Writing YAML tests](https://openfisca.org/doc/coding-the-legislation/writing_yaml_tests.html)

**OpenFisca: who uses it**
- The French government first built OpenFisca in 2011. New Zealand and other countries now use it. (Search snippet of the OECD OPSI attachment; the PDF was not read in full.) — [OECD OPSI whitepaper attachment: About OpenFisca](https://oecd-opsi.org/wp-content/uploads/2022/09/Whitepaper-Attachment-02-About-OpenFisca.pdf)
- New Zealand's Service Innovation Lab built an OpenFisca model of NZ law. Its first public output was the eligibility rules from the Rates Rebate Act, available through a UI and an API. A later project codified the Social Security Act 2018 in OpenFisca. (Search snippets.) — [digital.govt.nz: Turning the rules of government into code using OpenFisca](https://digital.govt.nz/blog/turning-the-rules-of-government-into-code-using-openfisca); [Service Innovation Lab: Legislation as code](https://serviceinnovationlab.github.io/projects/legislation-as-code)
- NZ Better Rules: "The tests describe a scenario along with the expected (policy) outcomes that the test should deliver". Combined with rules as code, machines can store and run large numbers of these tests. A practitioner's lesson: "defining, and coding are best done together, side by side." (Search snippets. The pages were not fetched, so each quote's exact page is not confirmed.) — [digital.govt.nz: What is Better Rules](https://digital.govt.nz/blog/what-is-better-rules); [digital.govt.nz: Legislation as code, modelling in real time](https://digital.govt.nz/blog/legislation-as-code-modelling-in-real-time)
- NSW: the team first tested OpenFisca on the Active Kids and Creative Kids rebates (Cost of Living programme). Fair Trading NSW then turned the Community Gaming Regulation 2020 into an OpenFisca-backed questionnaire that tells organisations whether a gaming activity is allowed and whether it needs an authority. Press coverage (2020) says OpenFisca is "more streamlined and flexible than custom code, which has had to be manually rewritten each time legislation changes". (Search snippets; the original NSW article now redirects to a generic page.) — [iTnews: NSW govt makes its first regulation machine-readable](https://www.itnews.com.au/news/nsw-govt-makes-its-first-regulation-machine-readable-554167); [Digital NSW: An Australian first](https://www.digital.nsw.gov.au/article/an-australian-first-nsw-translating-rules-as-code-to-make-compliance-easy); [ACS Information Age (2020)](https://ia.acs.org.au/article/2020/digitised-regulations-boost-policymaking.html)

**Catala (ICFP 2021)**
- Catala is "the first instance of a programming language designed with [prioritized default] logic as its core system". A default expression applies its consequence when its justification holds, "unless one of the exceptions applies". The base case and its exceptions can live in different parts of the code, as they do in statutes. — [Merigoux, Chataing, Protzenko, Catala, ICFP 2021 (arXiv)](https://arxiv.org/html/2103.03198v2); [ICFP 2021 listing](https://icfp21.sigplan.org/details/icfp-2021-papers/16/Catala-A-Programming-Language-for-the-Law)
- Priorities come from the syntax ("derived directly from the syntax tree of rules and definitions"). The `exception` keyword gives a definition priority over the one it overrides. If two definitions apply and neither is marked as an exception to the other, the program "aborts with a fatal error". A **conflict error** is raised when two or more exceptions are valid at once. An **empty error** occurs when nothing applies, and an enclosing default can catch it. Reading an input that was never set also aborts execution. — [Catala paper (arXiv HTML)](https://arxiv.org/html/2103.03198v2)
- Literate style: each paragraph of law is followed by its Catala code. The authors found modelling is "best achieved through pair-programming", with a Catala expert transcribing the statute "with the help of a legal expert". Lawyers said the keywords "improve readability". — [Catala paper (arXiv HTML)](https://arxiv.org/html/2103.03198v2)
- Dates are year/month/day triples. Durations are "always expressed as a number of days". The programmer must decide how a law's "two years" is read; for US §121 a year is 365 days under Regulation 1.121-1(c)(1). — [Catala paper (arXiv HTML)](https://arxiv.org/html/2103.03198v2)
- The evaluation, on US IRC §121 and French family benefits, found "a bug in the official implementation" of the French benefits. — [arXiv abstract 2103.03198](https://arxiv.org/abs/2103.03198v2)
- Follow-up work (2024): CUTECat, a concolic-testing tool for Catala, "can successfully generate hundreds of thousands of testcases covering all branches" of the French housing benefits and US §132. (Search snippet.) — [arXiv 2410.18212](https://arxiv.org/pdf/2410.18212v1)

**Blawx (Canada)**
- Blawx is a web-based, open-source (MIT) Rules as Code tool by Jason Morris. It has a Django server with a REST API, a Blockly visual editor, and an SWI-Prolog/s(CASP) reasoner. Its features include "Explainability", "Hypothetical reasoning" and a Scenario Explorer. Its README says it is "functional, but it is not production-quality software", "intended for educational and experimental purposes". — [GitHub: Lexpedite/blawx](https://github.com/Lexpedite/blawx)
- In a Government of Canada experiment, Blawx gave a breakdown of the legal reasoning behind each answer, which rule-makers could check. Code was written mainly by a non-programmer. One example encodes parts of the Old Age Security Act. (Search snippet of OECD OPSI's 2024 "Rules as Code in Canada" PDF.) — [OECD OPSI: Rules as Code in Canada (2024)](https://oecd-opsi.org/wp-content/uploads/2024/04/Rules-as-Code-in-Canada.pdf)
- A 2022 update made explanations translate machine-readable section IDs into readable names that link to the legislative text. (Search snippet.) — [Blawx development update, 29 Mar 2022](https://gauntlet173.github.io/post/2022-03-29_blawx_v1.3)

**OECD OPSI "Cracking the Code" (2020, Working Paper 42, Mohun & Roberts)**
- The report proposes an official machine-readable version of rules that sits alongside the natural-language text, instead of each third party interpreting and re-coding the rules separately. It flags open questions: the legal status of coded rules, "how versions should be governed", and how errors in coded rules are found and corrected. It cites NZ Better Rules and France as early examples. (From OPSI's summary pages.) — [OECD OPSI: Cracking the Code](https://oecd-opsi.org/publications/cracking-the-code/)

### Inferences
- Our `from`/`until` pair is more flexible than OpenFisca's "start date only, runs until the next entry" model. It also allows two failure modes that OpenFisca's model rules out by construction: overlapping versions and gaps. The loader should reject overlaps (Catala would call this a conflict error) and should either reject gaps or make them explicit (Catala's empty error; OpenFisca's `value: null` / `ParameterNotFoundError`).
- OpenFisca's per-value `metadata.reference` matches our `reason`/`approvedBy`. Rules as Code projects cite a source document for every value, which suggests each version should also point to a policy circular or clause, not just a free-text reason.
- Catala's lesson on durations applies directly to HR rules. "After one year of service", "per calendar year" and "within 30 days" all need an explicit reading (calendar or service year, inclusive or exclusive). That should be written into each typed question's definition, not left to each rule.
- Better Rules and Catala both support our tests-must-pass loader: tests are worked examples written with the policy owner, and the rules are wrong if they fail. Pair authoring (HR policy owner plus engineer) is the documented working model. Rules-authoring by HR alone is not.

### Gaps
- I did not get the full text of the OECD reports (PDFs) or the NSW lessons-learned pages: the GovCMS RaC page returned 403, and the NSW article now redirects. The GovCMS "five lessons" are therefore not captured.
- I found no evidence of Catala's production status in French administration (DGFiP or CNAF) in 2025–26: catala-lang.org returned no readable content, and the searches were swamped by "Catalan" results.
- I found no OpenFisca feature for bitemporal "as known at" queries. Its model is effective-date only.

## 2. In-house decision, eligibility and rule services at tech companies: storage, authoring, testing, versioning, caching and serving

### Takeaway
Public write-ups from Uber (2016, 2021) and DoorDash (2026) show the same pattern. Companies build their own engine when an off-the-shelf BRMS does not fit their language, stack or domain. They avoid inventing a DSL (they reuse JavaScript). They store versioned policies in a database behind an authoring UI. They gate promotion with simulation, shadow runs, backtesting and immutable "final" versions. I found no detailed public write-ups from the Indian companies named (Swiggy, Flipkart, Razorpay), nor from Grab or Zalando.

### Cited findings
**Uber, Customer Support Automation Platform (14 Jul 2021)**
- Uber built the platform because one-off automations per scenario "did not scale". It rejected Drools because of its own DSL's learning curve and because it is Java-based while Go is "preferred at Uber". It chose JavaScript over a custom DSL/JSONPath hybrid, and V8 over an in-house execution framework. — [Uber Engineering: Customer Support Automation Platform](https://www.uber.com/blog/customer-automation-platform/)
- Each policy is a DAG whose nodes hold JS snippets. Each node declares the data it needs ("hydrations"), which loads lazily and is fetched only once. Self-serve hydrations call typed RPCs (Thrift, Protobuf) or REST. GraphQL was rejected for schema complexity and performance. Storage is MySQL (Percona) via GORM with a Redis cache. — [Uber Engineering](https://www.uber.com/blog/customer-automation-platform/)
- **Version lifecycle:** Draft (editable) → Shadow (runs in production without affecting users; where user input is needed, the engine "randomly picks one of the possible inputs and runs the policy to termination") → Final (requires at least 60% of nodes hit in shadow and at least 24 h in shadow; final versions **cannot be modified**) → Live (one version per policy is the production default). Only final versions can be attached to experiments. — [Uber Engineering](https://www.uber.com/blog/customer-automation-platform/)
- **Testing:** a UI simulates scenarios, saves them as test cases and previews results. "Testing is required before any production release." Every policy action (timestamp, action, username) is written to a read-only audit log, and access goes through RBAC. Authoring is drag-and-drop with typed selectors generated from Thrift/Proto schemas, plus unit executors (`isEqual`, `includes`, AND/OR). Authoring still needed JSON and JS knowledge, and a no-code UI was planned. — [Uber Engineering](https://www.uber.com/blog/customer-automation-platform/)
- The article does not describe explanation of individual decisions. Its only scale figure is an expected data size of "<100k rows". — [Uber Engineering](https://www.uber.com/blog/customer-automation-platform/)

**Uber for Business ride policies (17 May 2016; older)**
- The team avoided writing a grammar, parser and AST evaluator, aiming to "create something reusable in a small, clean, and simple way". Rules are JavaScript expressions parsed with Esprima and evaluated safely against a set of facts with `static-eval`. The core is about 7 lines of glue code. The system has four layers: input (UI choices as JSON) → domain (atomic rules of the same type joined with `||`, different types with `&&`) → rule → execution. — [Uber Engineering: How Uber for Business verifies your ride in real time](https://www.uber.com/blog/uber-for-business-engineering-ride-policies)
- The budget was "tens of milliseconds". The measured mean was "around 100 micro seconds". A lazy evaluator that short-circuits on false was proposed for rules that need remote data. — [Uber Engineering (2016)](https://www.uber.com/blog/uber-for-business-engineering-ride-policies)

**DoorDash, "Fighting Fraud at Scale: Insights from building a real-time rules engine" (9 Mar 2026)**
- The engine separates fraud decision logic from application deployments. Rules are evaluated at **checkpoints**, and context is modelled as a **DAG of reusable facts**. Shadow evaluation, backtesting and controlled experimentation come before go-live. Backtesting replays recorded facts through the same engine to show what it would have decided had the rule existed then. A rule goes live only after shadow, backtest and/or experiment validation, with scoped, gradual rollout. — [DoorDash Engineering (search snippet; the page returned 403 to the fetcher)](https://careersatdoordash.com/?p=15737)
- About 10,000 RPS and about 15,000 facts. Incident mitigation time fell by more than 80%, and rule deployment went from days to minutes. The engine is expanding into Trust & Safety, Logistics and other areas as general-purpose decisioning. (From an aggregator summary, not the original article.) — [daily.dev summary of DoorDash post](https://daily.dev/posts/fighting-fraud-at-scale-insights-from-building-a-real-time-rules-engine-4hozdnao6)

**Others (snippets only)**
- Disney Streaming built "their own internal rule management and evaluation library" that breaks complex business cases into composable rules, to reduce recurring billing (churn) failures. (Search snippet; the article returned 403.) — [Disney Streaming on Medium](https://medium.com/disney-streaming/building-a-rule-engine-that-helps-to-optimize-recurring-churn-failures-at-scale-in-disney-a6b41bc6614b)
- Airtel's "Ramanujan" rule engine takes real-time, near-real-time and batch data and is built on an open-source stack. (Search snippet.) — [Airtel Digital: Ramanujan Engine part 1](https://medium.com/airteldigital/ramanujan-engine-part-1-d8997ad4059e)

**Payroll (Gusto)**
- Gusto Embedded can store several values for a company tax setting, each with an effective-from date, and uses the right one for calculations, payments and filings. Effective dates must fall on calendar-quarter boundaries. — [Gusto Embedded: Company tax requirements](https://embedded.gusto.com/blog/what-you-need-to-know-about-company-tax-requirements/)
- For unemployment-tax rate changes, the new rate applies to payrolls with check dates on or after the effective date, and backdated changes are reconciled at quarter end. Gusto's gross-to-net tax calculation is powered by Symmetry, which Gusto owns; that is a vendor-side claim. (Search snippets; exact help-centre page not confirmed.) — [Gusto Help: federal and state tax details](https://support.gusto.com/article/210730191328183/Add-or-edit-your-federal-and-state-tax-details-for-admins); [Symmetry customer story](https://www.symmetry.com/customer-stories/gusto-symmetry-payroll-compliance)

### Inferences
- The best-documented in-house engines (Uber 2021, DoorDash 2026) share a promotion ladder: draft → tested/simulated → shadow or backtest → immutable final → live. Our engine already has the first two steps (tests must pass to load). Making approved versions immutable and adding a "what would change" replay are the cheapest next steps. A replay would re-run recent real questions against the candidate ruleset and diff the answers.
- Uber's typed selectors generated from Thrift/Proto schemas parallel our typed question catalogue in `packages/contract`. Both limit what an author can reference to known fields.
- Uber's experience (authoring still needed JSON/JS; no-code planned, not delivered) is a caution against promising HR self-service editing of rules soon. A read-only Rules page plus PR-based changes fits the evidence.
- Payroll practice shows that retroactive changes are real in HR. Rather than recompute silently, Gusto snaps effective dates to quarters and reconciles at the boundary. Restricting allowed effective dates (e.g. leave-year start, month start) is a legitimate design simplification.

### Gaps
- I found no public engineering write-ups on rule or eligibility engines from Swiggy, Flipkart, Razorpay, Grab, Zalando, Airbnb, Netflix or Stripe within the search budget. This is absence of evidence, not evidence of absence.
- The full DoorDash 2026 article (storage, authoring, failure handling) and the Disney article could not be fetched (HTTP 403).
- There is no public detail on how Gusto's internal engine stores or versions rules.

## 3. Effective dating and temporal data: valid-from/valid-to, bitemporal data, as-of queries, Fowler's temporal patterns

### Takeaway
Fowler's patterns map directly onto our design. A rule version with `from`/`until` is **Effectivity**. A typed question answered "as at" a date is a **Temporal Property** accessor. A rule with a list of versions is a **Temporal Object**. Fowler advises avoiding full bitemporality where you can, for example by recording the inputs (and rule version) used with each decision. That is cheaper than querying "what did we believe on date X".

### Cited findings
- **Fowler, "Temporal Patterns" (16 Feb 2005, draft, not updated; older):**
  - **Audit Log** is cheapest but slow to query.
  - **Effectivity** marks an object with its valid period. It is explicit, so every user must handle the time aspect.
  - **Temporal Property** has an accessor that takes a date.
  - **Snapshot** gives a view of an object at one date.
  - **Temporal Object** holds explicit versions.
  - Fowler notes Effectivity is widely used "often because people don't know the more sophisticated patterns".
  - — [martinfowler.com: Temporal Patterns](https://martinfowler.com/eaaDev/timeNarrative.html)
- Fowler separates **actual time** (when it happened) from **record time** (when the system learned it). Record time suits cases like bills, "where you must explain what was known when a calculation ran". "Bi-temporality is the full solution, but it's always worth thinking of ways around it", for example keeping a detailed calculation trace. "Most of the updates that happen in practice are additive." — [martinfowler.com: Temporal Patterns](https://martinfowler.com/eaaDev/timeNarrative.html)
- **Fowler, "Bitemporal History" (7 Apr 2021):** record history is append-only; actual history can be revised. In the payroll example, Sally was paid at $6000 on Feb 25. On Mar 15 a raise to $6500, effective Feb 15, was recorded, and on Apr 5 it was corrected to $6400. Bitemporal history records the changes but does not work out compensating actions; that needs other mechanisms. Fowler advises avoiding bitemporality where possible, for example by not allowing retroactive changes or by storing input data with each action ("storing the salary on the paycheck"). If you must support retroactive changes, accept the complexity; "educating users" is among the hardest parts. Storage options are a bitemporal table (record and actual start/end) or event sourcing. — [martinfowler.com: Bitemporal History](https://martinfowler.com/articles/bitemporal-history.html)
- OpenFisca's model is effective-date only: start-dated values, dated formula names, inclusive `end` dates, `null` to retire. — [OpenFisca: Legislation evolutions](https://openfisca.org/doc/coding-the-legislation/40_legislation_evolutions.html)
- Gusto restricts effective dates to quarter boundaries and reconciles backdated changes at quarter end. — [Gusto Embedded](https://embedded.gusto.com/blog/what-you-need-to-know-about-company-tax-requirements/)

### Inferences
- Our rule versions use **effective (actual) time** (`from`/`until`). The ruleset as a whole has a **record time**: when the version was approved or merged (git commit plus `approvedBy`). Answering "what would the engine have said on 1 Mar, given the rules we had on 1 Mar" takes both. Git history gives record time for free if every decision records the ruleset revision. That is Fowler's recommended way around bitemporality: store the inputs and the rule version with each decision, e.g. on the leave application.
- Default the "as at" date in a question to the event date (the leave start date or the overtime date), not to now. This should be part of each typed question's contract, so callers cannot mix up "today" and "the date the thing happens".
- Keep edits additive: a new version with a new `from`. Never edit a published version in place. This matches Fowler's "additive" guidance, Uber's immutable final versions and OpenFisca's append-only parameter history.

### Gaps
- I found no HR-specific (leave or attendance) public case study of bitemporal rule storage within budget. Workday and SAP effective-dating were not researched; they likely belong to the BRMS/HCM vendor note.

## 4. Specificity and precedence (most specific wins, priority), conflict detection, and default or catch-all rules

### Takeaway
Two well-documented designs stand out. Catala makes precedence structural: an exception names what it overrides, and unresolved ties are fatal errors. Cedar makes it a fixed, simple rule: deny by default, and forbid beats permit. Both avoid silent "first match wins" ordering. A numeric `priority` field like ours works, but only if ties between overlapping rules are found when the rules load, not settled arbitrarily at run time.

### Cited findings
- Catala: priority comes from explicit `exception` relationships in the syntax. Two applicable definitions with no ordering "aborts with a fatal error". Two valid exceptions at once raise a conflict error. When nothing applies, an empty error is raised, which an enclosing default can catch. — [Catala paper (arXiv HTML)](https://arxiv.org/html/2103.03198v2)
- Cedar (AWS's open-source policy language): "no request is authorized ... unless there is a specific `permit` policy that grants it". "Even if a `permit` policy is satisfied, any satisfied `forbid` policy overrides it." If a policy errors during evaluation, it is skipped. Cedar rejected the alternative of denying the whole request on any error, but a skipped policy can never grant access, so the result falls back to deny. — [Cedar docs: Authorization](https://docs.cedarpolicy.com/auth/authorization.html)
- Fowler warns that "the interaction of rules can often be quite complex", especially with chaining, and that "a simple change in one place causes lots of unintended consequences". He advises limiting or avoiding chaining. — [martinfowler.com: RulesEngine (2009)](https://martinfowler.com/bliki/RulesEngine.html)
- Uber 2016 combined atomic rules by type: OR within a type, AND across types. That is a fixed composition rule rather than a priority. — [Uber Engineering (2016)](https://www.uber.com/blog/uber-for-business-engineering-ride-policies)

### Inferences
- For our 17 rules: (a) at load time, for each question, find pairs of versions whose date ranges overlap and whose `when` conditions could both match. If they share the same `priority`, reject the ruleset, as Catala's conflict error does. (b) Require exactly one catch-all (no `when`) version per lookup question for every date in its range, or else declare the empty result explicitly as "not covered, ask HR". This mirrors Catala's empty error, OpenFisca's `ParameterNotFoundError` and Cedar's default deny for yes/no questions.
- "Most specific wins" (plant beats company-wide, grade beats all grades) can be encoded either as a derived priority (more conditions means higher priority) or as Catala-style explicit overrides (`overrides: <ruleId>`). Explicit overrides are easier to explain and review than numbers. The research favours them when rules are written by people, but nothing here proves one is better at our scale.
- Keep rules non-chaining: a rule's `gives` should never be an input to another rule's `when`. That avoids the main failure mode Fowler describes.

### Gaps
- I did not research DMN hit policies (Unique, First, Priority, Collect and others) here. They are likely covered in the BRMS/DMN note and are the standard vocabulary for this question.
- I found no empirical data on how often rule conflicts reach production in in-house engines.

## 5. Explanation as a first-class output: returning the rule id, version and a reason with every decision

### Takeaway
Systems built for auditability return, or log, the identity of the deciding rules with every decision. Cedar returns the IDs of the policies that decided. OPA logs a decision ID and the bundle revision. Blawx returns a reasoning breakdown linked to statute sections. Uber logs authoring actions but did not describe per-decision explanation. Our `{ruleId, version, reason}` response is in line with these. What the evidence adds: log a decision ID and the ruleset revision, and redact inputs in logs.

### Cited findings
- Cedar's response includes "its decision along with some diagnostics". For Allow, the diagnostics list the satisfied permit policies. For a Deny from a forbid, they list the satisfied forbid policies. If no policy is satisfied, the list is empty. Errored policies are listed with their error details. — [Cedar docs: Authorization](https://docs.cedarpolicy.com/auth/authorization.html)
- Each OPA decision log event has `decision_id` ("Unique identifier generated for each decision for traceability"), `input`, `result`, `path`, `timestamp`, `metrics`, `labels`, and `bundles[_].revision` ("Revision of the bundle at the time of evaluation"). Before upload, OPA applies `data.system.log.mask` and records removed paths in `erased` and modified paths in `masked`. Logs upload as gzip JSON with retry, backoff and requeue. `max_decisions_per_second` drops events beyond the limit. — [OPA docs: Decision logs](https://www.openpolicyagent.org/docs/management-decision-logs)
- Blawx: answers come as a numbered list, each with one or more explanations. Section IDs in explanations are translated to readable names and linked to the law text. The Canadian government experiment valued the reasoning breakdown for vetting by rule-makers. (Search snippets plus the README.) — [GitHub: Lexpedite/blawx](https://github.com/Lexpedite/blawx); [Blawx dev update 2022](https://gauntlet173.github.io/post/2022-03-29_blawx_v1.3); [OECD OPSI: Rules as Code in Canada (2024)](https://oecd-opsi.org/wp-content/uploads/2024/04/Rules-as-Code-in-Canada.pdf)
- OpenFisca attaches a legal `reference` to each parameter value. — [OpenFisca: Legislation parameters](https://openfisca.org/doc/coding-the-legislation/legislation_parameters.html)
- Fowler suggests a "detailed calculation trace" as an alternative to full bitemporality. — [martinfowler.com: Temporal Patterns](https://martinfowler.com/eaaDev/timeNarrative.html)
- Uber 2021 audits policy changes (timestamp, action, username) but does not describe per-decision explanation. — [Uber Engineering](https://www.uber.com/blog/customer-automation-platform/)

### Inferences
- A complete answer from our engine should hold: the answer; `ruleId`; `version` (or its `from` date); `reason` (human text written by HR); a `ruleset` revision or hash; the `asAt` date used; and, for denials or "not covered", which check failed. The last item matters because Cedar's empty list on default deny gives nothing to show the user. "No rule matched" needs its own reason code.
- OPA's masking step suits our telemetry rules (no names, free text or money). Log `decision_id`, question type, `ruleId`, version, ruleset revision and outcome, but not raw inputs.
- Linking `reason` to a source (policy circular or clause) follows OpenFisca's `reference` and Blawx's statute links. It turns "Ask HR" answers into citations rather than assertions.

### Gaps
- I found no in-house tech-company engine that publicly documents returning the rule id with each decision. The evidence comes from policy-as-code tools (Cedar, OPA) and Rules as Code tools (Blawx).

## 6. The case against building your own (Fowler's RulesEngine warning, the inner-platform effect, maintenance), and when a small domain-specific engine is the right call

### Takeaway
The best-known warning, Fowler's 2009 "RulesEngine", is mainly against general-purpose, chaining rule engines sold on the promise that business users will edit rules. The same article recommends a small, domain-specific engine for a narrow context, heavily tested. The inner-platform effect is the risk that such an engine slowly turns into a poor copy of a programming language or database. Uber, NSW and Uber 2016 each chose against both extremes: no BRMS and no new DSL.

### Cited findings
- **Fowler (7 Jan 2009; older but still widely cited):** the claim that business people can write rules is "plausible" but "rarely works out in practice". Chaining "can easily end up being very hard to reason about and debug". His advice: keep rules few, limit chaining, test more heavily (including with production data), make changes to the rule base cause "early, visible pain", and limit rules to a narrow context. He suggests a team "build a small, domain-specific rules engine" for that context rather than adopt a general product, and recommends prototyping both before deciding. — [martinfowler.com: RulesEngine](https://martinfowler.com/bliki/RulesEngine.html)
- **Inner-platform effect:** the "tendency of software architects to replicate their development platform", usually poorly. In the entity-attribute-value example, the design "loses out on all the benefits" of the database: indexes, the optimiser and validity constraints. The Wikipedia page links to a Daily WTF piece, "Example: The Enterprise Rules Engine". — [Wikipedia: Inner-platform effect](https://en.wikipedia.org/wiki/Inner-platform_effect)
- **Uber 2021:** rejected Drools (DSL learning curve, Java versus Go), a custom DSL ("to avoid maintaining a custom DSL") and an in-house execution framework (less flexible, costlier) in favour of JS on V8. — [Uber Engineering](https://www.uber.com/blog/customer-automation-platform/)
- **Uber 2016:** deliberately avoided building a grammar and parser, reusing JS tooling in about 7 lines. — [Uber Engineering (2016)](https://www.uber.com/blog/uber-for-business-engineering-ride-policies)
- **NSW (2020 coverage):** custom code "has had to be manually rewritten each time legislation changes". This is an argument for rules as data or code with dates, against rules hard-coded in apps. — [ACS Information Age (2020)](https://ia.acs.org.au/article/2020/digitised-regulations-boost-policymaking.html) (search snippet)
- **OECD (2020):** version governance and error correction for coded rules are unresolved. — [OECD OPSI: Cracking the Code](https://oecd-opsi.org/publications/cracking-the-code/)

### Inferences
- Our engine matches most of Fowler's conditions for a justified in-house engine: a narrow domain (leave and extra hours), few rules (17), no chaining, tests that block loading ("early, visible pain"), and PR-based authoring rather than business-user editing.
- The inner-platform risk sits in `when`. If conditions grow into a general expression language (functions, arithmetic, lookups into other systems), we would be rebuilding a language without its tools. Two mitigations: keep `when` to equality and set membership over typed facts declared by the question, or follow Uber and use a sandboxed subset of JS/TS for rare complex cases instead of a homegrown grammar.
- Fowler's "prototype both" advice suggests a time-boxed comparison against an off-the-shelf option (e.g. a DMN engine or a policy-as-code tool) before rule count or scope grows a lot. The other approach notes should give the comparison points.
- The strongest argument against our design is maintenance by a small team: owners, approval flow, tooling and docs all fall on us. The 2026 DoorDash case shows such engines tend to grow into "general-purpose decisioning", which is how inner platforms start.

### Gaps
- I found no quantitative study comparing total cost of ownership for in-house engines against BRMS.
- The Daily WTF "Enterprise Rules Engine" article was not fetched; it is anecdotal anyway.

## 7. Scale and topology: embedded library or service, in-memory rule sets, caching by ruleset version, batch decision APIs, fail-closed behaviour

### Takeaway
Evaluating a small in-memory ruleset takes microseconds (Uber 2016: about 100 µs mean). At our scale, latency does not decide between embedded and service. The real cost is fetching data, so engines such as Uber's 2021 hydrations and DoorDash's facts DAG invest in lazy, de-duplicated loading of facts. Versioned bundles tie every decision to a ruleset revision. Fail-closed is the documented default in authorisation-style engines (Cedar).

### Cited findings
- Uber 2016: mean rule evaluation of "around 100 micro seconds" against a "tens of milliseconds" budget. A lazy evaluator that short-circuits was proposed for remote facts. — [Uber Engineering (2016)](https://www.uber.com/blog/uber-for-business-engineering-ride-policies)
- Uber 2021: lazy, de-duplicated data fetchers. MySQL storage with a Redis cache. Execution was blocking, and async execution with retries was planned for slow channels. Parallel execution was not supported. — [Uber Engineering](https://www.uber.com/blog/customer-automation-platform/)
- DoorDash 2026: about 10k RPS and about 15k facts. Facts are modelled as a reusable DAG, rules are evaluated at checkpoints, and changes ship in minutes without redeploying the application. (Aggregator and search snippets.) — [daily.dev summary](https://daily.dev/posts/fighting-fraud-at-scale-insights-from-building-a-real-time-rules-engine-4hozdnao6); [DoorDash Engineering](https://careersatdoordash.com/?p=15737)
- OPA records the bundle revision with each decision. Decision logs are buffered, rate-limited and retried. — [OPA docs: Decision logs](https://www.openpolicyagent.org/docs/management-decision-logs)
- Cedar: default deny; policies that error are skipped and cannot grant access. — [Cedar docs: Authorization](https://docs.cedarpolicy.com/auth/authorization.html)
- OpenFisca serves rule sets over a web API (NZ Rates Rebate example) and also runs as a Python library. — [digital.govt.nz (search snippet)](https://digital.govt.nz/blog/turning-the-rules-of-government-into-code-using-openfisca); [OpenFisca docs](https://openfisca.org/doc/coding-the-legislation/legislation_parameters.html)

### Inferences
- Embedded (in the BFF's adapter) versus HTTP service is a deployment choice, not a performance one, for 17 rules. Choose by ownership and release cadence. A separate service makes sense only if rules must change without redeploying the BFF (DoorDash's driver) or if other consumers need them (OpenFisca's "one rule set, many applications" argument, which NSW repeated).
- Compute a content hash of the loaded ruleset and return it with every decision. Use it as the cache key for any memoised answers, and log it, as OPA does with bundle revisions. Hot reload, if added, should swap the ruleset only after the whole new set has loaded and passed its tests. That keeps the tests-must-pass rule.
- Fail-closed should mean different things per question type. Yes/no eligibility defaults to "no, ask HR", like Cedar's default deny. A lookup such as an entitlement should return an explicit "not covered" error (OpenFisca's `ParameterNotFoundError`, Catala's empty error), never a silent zero.
- A batch API (many employees or dates in one call) matters for screens like team calendars or monthly extra-hours views. OpenFisca's vectorised parameters show the pattern, but I found no in-house HR example.

### Gaps
- I found no public data on ruleset cache-invalidation strategies or on batch decision APIs in in-house HR engines.
- The DoorDash failure handling (fail-open or fail-closed under timeouts) is not described in the material I could access.
