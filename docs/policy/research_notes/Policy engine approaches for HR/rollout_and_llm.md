# Rolling out a rules/policy engine safely, and what LLMs can and cannot do with policy documents

Research notes, current as of 14 Dec 2026. Context: One App (employee-experience app, large Indian manufacturer). Leave and overtime rules have already moved into a small engine, checked against a 630-case golden parity file captured from the old code. An Ask HR assistant quotes rule values rather than free-text policy. Older sources are dated inline.

## 1. Rollout and migration patterns: what works, with concrete examples

### Takeaway
The evidence favours incremental displacement (strangler fig, one domain at a time), with old and new running side by side and their results compared before the new path is trusted. The pattern is: capture behaviour, shadow-compare on real traffic, canary to a small slice, then cut over. Big-bang replacement and "feature parity" plans are the most-cited causes of failure. Payroll, the closest analogue to HR rules, has a well-documented disaster (Phoenix) where a parallel run and a gradual rollout were advised and skipped.

### Cited Findings
**Strangler fig, parallel change, legacy displacement patterns**
- Strangler fig: build the new system around the edges of the old one and let it grow until the old one can be retired, rather than rewriting everything at once. Fowler's bliki entry dates from 2004 and was revised later. — [Fowler, StranglerFigApplication](https://martinfowler.com/bliki/StranglerFigApplication.html) (from background knowledge; not re-fetched this session)
- Parallel change (expand, migrate, contract): introduce the new interface alongside the old, migrate callers, then remove the old one. Danilo Sato, 2014. — [Fowler bliki, ParallelChange](https://martinfowler.com/bliki/ParallelChange.html) (from background knowledge; not re-fetched)
- Thoughtworks' "Patterns of Legacy Displacement" (Cartwright, Horn and Lewis; published 20 July 2021, revised 5 March 2024) lists "parallel run", "fork on ingress" and "diversion of flow" as cutover and coexistence strategies. Pattern definitions:
  - **Dark Launching:** "call a new back-end feature without using its results" to assess its impact.
  - **Canary Release:** roll out to a subset of users first.
  - **Transitional Architecture:** scaffolding meant to be removed after displacement.
  - **Legacy Mimic:** the new system interacts with the old one so the old system is unaware of the change.
  - **Event Interception**, **Divert the Flow**.
  — [martinfowler.com, Patterns of Legacy Displacement](https://martinfowler.com/articles/patterns-legacy-displacement/)
- The same authors report that programmes built on "Feature Parity and Big Bang releases" often failed: "Where they had taken a waterfall 'big bang' approach to the programme this meant abandoning the majority of the work." Simply "defining and agreeing current 'as is' functionality was a huge effort", and that "led to a plan for a large single 'big bang' cut-over release". The business saw parity as "lower risk", but the authors' experience contradicted that. — [Patterns of Legacy Displacement](https://martinfowler.com/articles/patterns-legacy-displacement/)

**Shadow mode / dual-run with a comparison harness (GitHub Scientist)**
- Scientist runs the old path (control) and the new path (candidate) side by side in production. The user always gets the control result, and mismatches and exceptions are logged. Scientist 1.0, a Ruby library, was released in Feb 2016 (older info). — [InfoQ, 2016](https://www.infoq.com/news/2016/02/github-scientist-refactoring); [GitHub blog, Move Fast and Fix Things (Dec 2015)](https://github.blog/engineering/engineering-principles/move-fast/)
- GitHub used it to swap its merge implementation for an in-memory libgit2 merge (2015). It used it again in 2023 to move to merge-ort, comparing timing and correctness on live traffic. One rebase experiment ran about 730k times on 0.5% of actors: the old path used about 2.56 hours of compute, merge-ort under 10 minutes. — [GitHub blog, Scaling merge-ort across GitHub (Jul 2023)](https://github.blog/engineering/infrastructure/scaling-merge-ort-across-github)
- At launch GitHub warned that Scientist adds performance overhead and is not meant for code with side effects. Only pure decision functions should be dual-run. — [The Next Web, 2016](https://thenextweb.com/news/github-wants-to-help-you-test-ruby-pull-requests-with-its-new-scientist-tool)

**Observe-before-enforce modes in policy engines (the closest analogue to "dry run against the real population")**
- OPA Gatekeeper constraints take `enforcementAction` = `deny`, `dryrun` or `warn`:
  - `dryrun` records violations without blocking, and the audit reports violations across existing resources.
  - `warn` admits the object but returns a warning.
  - If the field is omitted, the default is `deny`.
  — [Google Cloud Policy Controller docs, Auditing using constraints](https://docs.cloud.google.com/kubernetes-engine/policy-controller/docs/how-to/auditing-constraints); [OneUptime, Gatekeeper enforcement actions (2026)](https://oneuptime.com/blog/post/2026-07-25-gatekeeper-enforcement-actions/view)
- Recommended Gatekeeper sequence: apply as `dryrun`, wait for a full audit, review the violation count, test allowed and disallowed cases offline (Gator), remediate or exempt narrowly, then switch to `deny`. — [OneUptime (2026, third-party blog)](https://oneuptime.com/blog/post/2026-07-25-gatekeeper-enforcement-actions/view)
- Kyverno validate rules default to Audit, which reports violations in a PolicyReport without blocking; Enforce is opt-in. The field name differs by version (`failureAction` vs `validationFailureAction`). — [KodeKloud notes on Kyverno failure action](https://notes.kodekloud.com/docs/Prep-Course-Kyverno-Certified-Associate-KCA-Certification/Validate-Rules/Failure-Action/page) (training notes, not official docs)

**OPA adopters (the evidence is about scope, not detailed rollout stories)**
- The CNCF graduation announcement (Feb 2021, older info) names Goldman Sachs, Netflix, Pinterest and T-Mobile as production users. — [CNCF, 2021](https://www.cncf.io/announcements/2021/02/04/cloud-native-computing-foundation-announces-open-policy-agent-graduation/)
- Goldman Sachs uses OPA for Kubernetes admission control and for provisioning RBAC, PV and quota resources in multi-tenant clusters. Netflix uses it for service-to-service authorisation, with development teams controlling authorisation for their own apps. — [OPA ADOPTERS.md](https://raw.githubusercontent.com/open-policy-agent/opa/main/ADOPTERS.md); [Styra, Scaling OPA (SugarCRM, Atlassian, Netflix)](https://styra.com/?p=31457) (vendor)

**Payroll: parallel run and gradual rollout (Phoenix, Canada)**
- Gartner advised PSPC to roll Phoenix out gradually, starting with departments with less complex payrolls, and to run it in parallel with the old system. Executives instead shut the old system down at go-live, ignoring the outside risk assessment. A pilot was cancelled in June 2015 (OAG 2018 report). — [IEEE Spectrum](https://spectrum.ieee.org/canadian-governments-phoenix-pay-system-an-incomprehensible-failure); [OAG 2018, Building and Implementing Phoenix](https://www.oag-bvg.gc.ca/internet/English/att__e_43045.html); [Wikipedia summary](https://www.wikipedia.org/wiki/Phoenix_Pay_System)
- The Auditor General's 2026 report on the replacement pay system draws two lessons:
  - Pay rules and processes should be simplified and standardised before launching a new system, to avoid costly customisation.
  - Running two pay systems in parallel for several years is costly and complex; the transition plan aims in part to avoid that.
  The lesson is to run in parallel, but for a bounded period. — [OAG Canada 2026, Modernizing the pay system](https://www.canada.ca/en/auditor-general/our-work/audit-reports/auditor-general-report-2026-modernizing-pay-system.html)
- PSPC's own lessons-learned page (citing a 2018 Goss Gilroy review) stresses realistic complexity assessment, disciplined testing and "readiness across the full business ecosystem, not simply technical configuration". — [PSPC lessons learned](https://www.canada.ca/en/public-services-procurement/services/pay-pension/pay-administration/integrated-strategy-human-resources-pay/transformation/lessons-learned.html)

**Golden master / characterisation tests and feature flags**
- A characterisation test records what existing code actually does, bugs included, so a change can be checked for unintended behaviour change. The term was coined by Michael Feathers (*Working Effectively with Legacy Code*, 2004). — [Wikipedia, Characterization test](https://en.wikipedia.org/wiki/Characterization_test) (background knowledge; not re-fetched)
- Feature toggles fall into release, experiment, ops and permission types. They have a carrying cost, so release toggles should be short-lived and removed. — [Pete Hodgson, Feature Toggles, martinfowler.com (2017)](https://martinfowler.com/articles/feature-toggles.html) (background knowledge; not re-fetched)
- A Nov 2026 paper argues that most validation of executable legal rules compares encodings with official code, calculators or a single official outcome. Its point is that none of those grades the rules against independent records of real outcomes across law versions. — [arXiv 2611.24055, Grading Executable Legal Rules Against Independent Records](https://arxiv.org/pdf/2611.24055)

### Inferences
- The 630-case golden parity file is a characterisation test. It proves the engine matches the old code on those inputs, not that either matches the HR policy, and not that it matches on the real input distribution. The usual next layer is Scientist-style shadow evaluation on live requests: run both paths, serve the old result, log mismatches. That is cheap here because leave and overtime eligibility are pure functions without side effects, which is exactly the case Scientist is designed for.
- Canary by plant or tenant mirrors both the canary pattern and Gartner's advice for Phoenix: start with the least complex population. A simpler plant, or one employee band, goes first.
- "Read-only catalogue first" lines up with the 2026 OAG lesson (simplify and standardise rules before automating) and with observe-before-enforce modes (`dryrun`, Audit). The team's read-only Rules page in Studio (commit 827ca6f) is consistent with this.
- Parallel runs should be time-boxed with explicit exit criteria, such as "N weeks with zero unexplained mismatches". Phoenix shows that skipping them is dangerous; the 2026 OAG report shows that running them for years is costly.

### Gaps
- I found no public, detailed case study of a bank or insurer BRMS migration (IBM ODM, FICO Blaze, Drools, Pega) with measured outcomes of shadow or parallel runs. Most published material is vendor marketing.
- I found no primary engineering write-up of Netflix's or Goldman's rollout mechanics for OPA, such as shadow mode or decision-log comparison. Only adopter listings and vendor summaries turned up.
- The Fowler "Parallel Running" pattern page returned 404 (the URL may have moved). I used the legacy-displacement index instead.
- The original GitHub "Move Fast and Fix Things" post (Dec 2015) was not fetched in full; details come from summaries and the 2023 merge-ort post.

## 2. Governance during rollout: ownership, approvals, simulation, effective dating, rollback, decision logs

### Takeaway
Policy-as-code tools give strong, citable precedents for three things: observe-before-enforce modes, population-wide audits ("what would this rule flag today?") and decision logs. For HR-specific governance (maker-checker approval, named policy owners, effective-dated releases), I found practitioner material but no independent studies. The EU AI Act's high-risk obligations (logging, human oversight, informing workers) set a useful bar for audit and explanation, even though a deterministic, human-authored rules engine is probably outside its definition of an "AI system".

### Cited Findings
- Gatekeeper's audit evaluates constraints against all existing resources and reports violations; `dryrun` does this without enforcement. This is the infrastructure equivalent of "who would this change affect?" — [Google Cloud Policy Controller, auditing constraints](https://docs.cloud.google.com/kubernetes-engine/policy-controller/docs/how-to/auditing-constraints)
- OPA can emit decision logs. Each records the input, the result, the policy bundle revision and a decision ID. Sensitive input fields can be masked before logs leave the process. — [OPA docs, Decision Logs](https://www.openpolicyagent.org/docs/management-decision-logs) (background knowledge; not re-fetched this session)
- Governance is "the process that coordinates and controls all activities surrounding the evolution of rules project artefacts". Practitioners describe rulesets that, without it, became "a constant, unpleasant surprise" where new rules caused unexplained behaviour in unrelated areas. — [BRCommunity practitioner article](https://brcommunity.com/articles.php?id=b546) (practitioner, older)
- PSPC's post-Phoenix oversight model centres on a layered oversight structure plus business readiness, not only technical configuration. — [PSPC lessons learned](https://www.canada.ca/en/public-services-procurement/services/pay-pension/pay-administration/integrated-strategy-human-resources-pay/transformation/lessons-learned.html)
- EU AI Act benchmarks for high-risk employment systems (statute text via artificialintelligenceact.eu; not re-fetched this session):
  - Logging and record-keeping duties.
  - Human oversight by competent people.
  - Deployers must inform workers' representatives and affected workers before putting a high-risk AI system into service at the workplace (Art. 26(7)).
  - Affected persons have a right to a clear explanation of the AI system's role in a decision (Art. 86).
  — [AI Act Art. 26](https://artificialintelligenceact.eu/article/26/); [Art. 86](https://artificialintelligenceact.eu/article/86/)
- India's DPDP Act s.8(3): where personal data is likely to be used to make a decision that affects the data principal, the fiduciary must ensure its completeness, accuracy and consistency. — [DPDP Act 2023 (MeitY PDF)](https://www.meity.gov.in/writereaddata/files/Digital%20Personal%20Data%20Protection%20Act%202023.pdf) (statute text from background knowledge; not re-fetched)

### Inferences
- A defensible HR rule-change workflow, assembled from the precedents above:
  1. **Draft:** a named HR policy owner per rule.
  2. **Dry run:** the proposed rule is evaluated against the current employee population and recent requests, and the output is a diff such as "N employees' balance changes; M pending requests flip from approve to reject".
  3. **Maker-checker approval:** a second HR approver, plus IT for structural changes.
  4. **Effective-dated publish:** rules carry `effective_from`, so past decisions stay reproducible under the version in force at the time.
  5. **Decision log:** every decision stores the input snapshot, the rule ID and version, and the output.
  6. **Rollback:** re-point to the previous version.
- Decision logs must follow the repo's own telemetry rule and DPDP minimisation: log rule IDs and outcomes, mask or omit names and free text.
- Effective dating matters more in HR than in infrastructure policy. Leave accrual, overtime caps and plant-specific rules change mid-year, and disputes are about what the rule was on that date.

### Gaps
- I found no independent study of maker-checker or approval workflows for HR rule changes, or of business-user authoring rates in commercial HR suites (Workday, SAP SuccessFactors, Oracle). The evidence is vendor documentation only, which I did not pursue.
- I found no published example of an HR "impact simulation" feature with measured outcomes.

## 3. Common failure modes of rules-engine programmes

### Takeaway
The recurring failures are:
- big-bang cutover with a "feature parity" target
- no business involvement while the rule base grows
- rules sprawl and opaque interactions
- late testing
- loss of explainability

Most sources are practitioners and consultancies, so treat them as experience reports rather than controlled evidence.

### Cited Findings
- Big-bang and parity plans failed often enough that the Thoughtworks authors built their whole pattern language around avoiding them. — [Patterns of Legacy Displacement](https://martinfowler.com/articles/patterns-legacy-displacement/)
- One BRMS case: after "a long initial period, lacking any substantive business involvement", the "rule base exploded in size". A business operations review found the system "unfit for purpose". Even technical users could not explain behaviour because rules were "buried" in application logic. — [BRCommunity practitioner articles](https://brcommunity.com/articles.php?id=b546), [related](https://www.brcommunity.com/articles.php?id=b566) (practitioner, older; the search tool could not cleanly attribute each quote to one of the two articles)
- Treating rules as ordinary design documents means "there is no way to test business rules until late in the project". — [BPM Institute, Seven Deadly Sins of Business Rules](https://bpminstitute.org/resources/articles/seven-deadly-sins-business-rules) (older)
- BRM is "usually a paradigm shift in software development", and IT may resist giving up business logic. — [ACTICO, 10 lessons learned](https://www.actico.com/blog-en/10-lessons-learned-business-rules-management-projects/) (vendor)
- The "80% trap": a client whose rules analysis was "80% complete, or so they thought", which is the "big bucket o' rules" approach. — [Decision Management Solutions via AITopics](https://aitopics.org/doc/news:37ECE1AC) (consultancy)
- Phoenix: no gradual rollout, no parallel run, and complexity in pay rules that was not simplified first. — [IEEE Spectrum](https://spectrum.ieee.org/canadian-governments-phoenix-pay-system-an-incomprehensible-failure); [OAG 2026](https://www.canada.ca/en/auditor-general/our-work/audit-reports/auditor-general-report-2026-modernizing-pay-system.html)
- Shadow-comparison has a cost: Scientist adds performance overhead. — [The Next Web, 2016](https://thenextweb.com/news/github-wants-to-help-you-test-ruby-pull-requests-with-its-new-scientist-tool)
- Toggle debt: feature flags carry ongoing cost if not removed. — [Hodgson, Feature Toggles](https://martinfowler.com/articles/feature-toggles.html) (not re-fetched)

### Inferences
- The team's design already counters several of these:
  - domain-by-domain scope (leave and overtime only), against big-bang
  - a parity file, against no tests
  - a read-only Rules page, against invisible rules
  - Ask HR quoting rule values, against losing explanation
- Remaining exposure:
  - whether HR policy owners will actually review or author anything
  - sprawl once plants and bands add exceptions
  - drift between the parity fixture and the live input distribution
- "Business users never author" is the most common disappointment in the BRMS literature. A realistic goal is for HR to review, approve and parameterise (thresholds, caps, effective dates), while engineers keep rule structure. That matches a read-only-first approach.

### Gaps
- I found no quantitative data on how often BRMS programmes fail or on the share of rules actually authored by business users. Vendor case studies dominate.
- I found no published data on rules-engine performance surprises in HR contexts.

## 4. LLMs and policy: decision-maker vs author, explainer or tester

### Takeaway
The evidence strongly favours deterministic, human-reviewed rules as the decision-maker, with LLMs as assistants for drafting rules from policy, explaining results and generating tests. The reasons:
- RAG chatbots on legal and policy text still produce confidently wrong answers at material rates.
- Organisations are liable for what their chatbots say.
- LLM inference is not reproducible even at temperature 0.
- LLM-generated rules-as-code matches gold behaviour only partially without human review.

### Cited Findings
**Liability for chatbot answers**
- *Moffatt v. Air Canada*, 2024 BCCRT 149 (14 Feb 2024, older but still the leading case):
  - Air Canada's website chatbot told a customer he could claim a bereavement fare retroactively, which the written policy did not allow.
  - The tribunal rejected Air Canada's argument that the chatbot was "a separate legal entity responsible for its own actions".
  - It found negligent misrepresentation and awarded C$650.88 plus interest and fees.
  - Commentators note Air Canada's failure to explain how the bot worked, or to stress that its written policies take precedence.
  — [ABA Business Law Today](https://www.americanbar.org/groups/business_law/resources/business-law-today/2024-february/bc-tribunal-confirms-companies-remain-liable-information-provided-ai-chatbot/); [McCarthy Tétrault](https://www.mccarthy.ca/en/insights/blogs/techlex/moffatt-v-air-canada-misrepresentation-ai-chatbot); [CRT decision](https://decisions.civilresolutionbc.ca/crt/crtd/en/525448/1/document.do)
- NYC MyCity business chatbot (Mar–Apr 2024, older) gave wrong employment-law answers. It said employers could take workers' tips, that there were no rules on notifying staff of schedule changes, and that firing someone for complaining about sexual harassment was legal. The city kept it online with added disclaimers. — [The Markup, 29 Mar 2024](https://themarkup.org/news/2024/03/29/nycs-ai-chatbot-tells-businesses-to-break-the-law); [SHRM](https://www.shrm.org/topics-tools/employment-law-compliance/nyc-ai-chatbot-faulty-legal-advice); [Fortune](https://fortune.com/2024/04/04/new-york-city-ai-chatbot-telling-businesses-to-break-law/)

**Accuracy of RAG over legal text**
- Stanford RegLab/HAI study of commercial legal RAG tools (preprint May 2024; *Journal of Empirical Legal Studies* 2025, 22:216–242):
  - Lexis+ AI and Ask Practical Law AI hallucinated on more than 17% of queries; Westlaw AI-Assisted Research hallucinated nearly twice as often.
  - Lexis+ AI was accurate on 65% of queries, Westlaw on 42%.
  - The tools did better than general GPT-4 but were not "hallucination-free" despite vendor claims.
  - A cited source can exist yet not support the claim.
  — [Stanford HAI](https://hai.stanford.edu/news/ai-trial-legal-models-hallucinate-1-out-6-or-more-benchmarking-queries); [Magesh et al. 2025 PDF](https://nlp.stanford.edu/~manning/papers/Magesh-Hallucination%E2%80%90Free-2025.pdf)

**Determinism**
- At temperature 0, 1,000 completions of the same prompt on Qwen3-235B produced 80 distinct outputs; the most common appeared 78 times. The cause is lack of batch invariance: server load changes batch size, which changes numerics. LLM APIs "are still not deterministic in practice". (Horace He, Thinking Machines, 10 Sep 2025.) — [Thinking Machines, Defeating Nondeterminism in LLM Inference](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/)

**LLMs translating policy into code (Rules as Code)**
- Beeck Center / Digital Benefits Network report (24 Mar 2025) ran four experiments with several LLMs on SNAP and Medicaid policy in seven states. Findings:
  - LLMs "are capable of supporting the process of generating code from policy" but "still require external knowledge and human oversight within an iterative process for any policies containing complex logic".
  - Results are better "when prompts are detailed and the policy logic is simple".
  - Web chatbots showed "mixed results, often risking incorrect information presented in a confident tone".
  - "Humans must be in the loop to review outputs"; "Accuracy and equity considerations must outweigh efficiency in high-stakes benefits systems."
  — [Digital Government Hub summary](https://digitalgovernmenthub.org/library/ai-powered-rules-as-code-experiments-with-public-benefits-policy-summary-key-takeaways/); [Beeck Center announcement](https://beeckcenter.georgetown.edu/the-digital-benefits-network-and-massive-data-institute-experiment-with-ai-to-translate-public-benefits-policies-into-software-code/)
- LLM-generated decision models from legal text (arXiv 2604.17153, 2026) matched the gold standard on only 51–53% of test scenarios, and the generated models were typically simpler than the gold ones. The dataset has 95 decision models. — [arXiv 2604.17153](https://arxiv.org/html/2604.17153)
- Other recent work:
  - An ICML 2026 multi-agent pipeline generating Catala from the German Corporate Income Tax Act (KStG), evaluated on 8 sections and 25 paragraphs. — [ICML 2026, Law to Code](https://icml.cc/virtual/2026/80583)
  - An NLLP 2025 benchmark for LLM-generated Catala from tax law, motivated by manual translation being labour-intensive. — [ACL Anthology 2025.nllp-1.4](https://aclanthology.org/2025.nllp-1.4/)
- Catala's design aims for a one-to-one correspondence between a legal paragraph and its code, which helps human review of each provision. — [Merigoux et al., Catala (2021)](https://arxiv.org/pdf/2103.03198)
- Older (2023) GPT-3 experiments on extracting DMN decision tables from text: 72 experiments. — [CEUR-WS Vol-3485](https://ceur-ws.org/Vol-3485/paper3896.pdf)
- A closed-loop method has an LLM regenerate DMN XML and test cases until a Camunda engine validates them. An "out-of-the-box" error rate of about 4.5% is reported (abstract only, treat as provisional). — [CSIT journal](https://csitjournal.khmnu.edu.ua/index.php/csit/article/download/486/317/1583)

**AI in employment decisions: litigation**
- *Mobley v. Workday* (N.D. Cal.): on 16 May 2025 the court preliminarily certified a nationwide ADEA collective over AI screening. The theory is that the vendor can be liable as the employers' "agent". — [Davis Wright Tremaine](https://www.dwt.com/blogs/employment-labor-and-benefits/2025/05/ai-hiring-age-discrimination-federal-court-workday); [Proskauer](https://www.proskauer.com/blog/ai-bias-lawsuit-against-workday-reaches-next-stage-as-court-grants-conditional-certification-of-adea-claim)

### Inferences
- These findings support the Ask HR design, where answers quote rule values from the engine rather than paraphrasing free-text policy:
  - The Moffatt and MyCity failures were free-text answers that contradicted the authoritative policy.
  - Quoting the engine's value, plus a link to the rule ID and version, makes the answer the same as the decision.
- The residual risk is the LLM's wording around the value: wrong conditions, an omitted exception, a confident tone on out-of-scope questions. Ways to reduce it:
  - Refuse or route to HR when no rule matches.
  - Show the rule source and effective date.
  - Run an evaluation set of HR questions checked against engine outputs.
- With 51–53% scenario agreement for generated decision models, and Beeck's "complex logic needs human oversight", LLMs are not ready to write production HR rules unsupervised. The well-supported use is LLM drafts → human review → the golden and shadow test harness decides. The existing 630-case parity file is the gate any LLM-drafted rule must pass.
- Non-determinism alone rules out an LLM as the system of record for entitlements. The same request could get different answers, and Art. 86-style explanations or a DPDP s.8(3) "accuracy and consistency" duty could not be met reproducibly.
- Useful LLM roles that don't decide anything:
  - drafting rule changes from a policy circular
  - generating edge-case tests (boundary dates, half days, plant exceptions) for human triage
  - plain-language explanation of a decision from the decision log
  - flagging policy text that has no matching rule, i.e. coverage gaps

### Gaps
- I found no study measuring the accuracy of an HR-policy RAG chatbot specifically, as opposed to legal research tools or city business guidance.
- I found no peer-reviewed evaluation of LLM-generated Rego or of LLM-generated test suites for business rules.
- I found no study on LLM explanations of deterministic decisions in HR.
- I did not check later developments in *Mobley v. Workday* after mid-2025.

## 5. Regulation relevant in 2026: EU AI Act and India DPDP

### Takeaway
EU AI Act:
- Employment AI is high-risk under Annex III point 4.
- After the Digital Omnibus, the stand-alone Annex III obligations apply from 2 Dec 2027 (previously 2 Aug 2026).
- Systems based on rules defined solely by humans are excluded from the definition of "AI system", which strongly favours a deterministic engine over an LLM decider.

India:
- The DPDP Rules were notified in Nov 2025, and most obligations, including the s.7(i) "employment purposes" legitimate use, apply from about 13 May 2027.
- There is no GDPR-style right against automated decisions, but s.8(3) requires accuracy and consistency for data used in decisions.

### Cited Findings
**EU AI Act**
- Annex III point 4 (employment) covers AI for recruitment or selection. It also covers AI for decisions affecting terms of work relationships, promotion or termination, task allocation based on behaviour or traits, and monitoring or evaluating performance. — [AI Act Annex III](https://artificialintelligenceact.eu/annex/3/) (statute; from background knowledge, not re-fetched)
- Art. 6(3) lets an Annex III system escape high-risk status if it does not pose a significant risk. Examples: it performs a narrow procedural task, improves a prior human activity, or performs a preparatory task. A system that profiles natural persons is always high-risk. — [AI Act Art. 6](https://artificialintelligenceact.eu/article/6/) (not re-fetched)
- Recital 12: the "AI system" definition "should not cover systems that are based on the rules defined solely by natural persons to automatically execute operations". — [AI Act Recital 12](https://artificialintelligenceact.eu/recital/12/) (not re-fetched)
- Territorial scope reaches non-EU providers and deployers where the system's output is used in the EU. — [AI Act Art. 2](https://artificialintelligenceact.eu/article/2/) (not re-fetched)
- Digital Omnibus on AI:
  - Provisional agreement on 6 May 2026, confirmed by Council representatives on 13 May.
  - Fixed new dates replaced the Commission's proposed conditional trigger: stand-alone Annex III systems apply from 2 Dec 2027.
  - Art. 50 transparency applies from 2 Aug 2026.
  - The Art. 4 AI-literacy duty was softened to "support the development of AI literacy".
  — [Gibson Dunn](https://www.gibsondunn.com/eu-ai-act-omnibus-agreement-postponed-high-risk-deadlines-and-other-key-changes/)
- Secondary sources report final adoption (EP 16 Jun 2026, Council 29 Jun 2026), publication as Regulation (EU) 2026/1744 on 24 Jul 2026 and entry into force on 27 Jul 2026. They also put Annex I product-embedded systems at 2 Aug 2028. — [regulation-ai.eu](https://www.regulation-ai.eu/en/omnibus/); [Usercentrics](https://usercentrics.com/knowledge-hub/eu-ai-act-high-risk-delay-article-50-transparency-consent/); [CSA research note](https://labs.cloudsecurityalliance.org/research/csa-research-note-eu-ai-act-omnibus-vii-deadline-delay-20260/) (not verified against the Official Journal)

**India DPDP**
- The DPDP Rules 2025 were gazetted on 13 Nov 2025 and announced on 14 Nov 2025. Phasing: Data Protection Board provisions immediately, consent-manager provisions at 12 months, and most obligations at 18 months (around 13 May 2027). — [PIB backgrounder](https://pib.gov.in/PressReleasePage.aspx?PRID=2190655); [Taxmann](https://www.taxmann.com/post/blog/analysis-indias-dpdp-act-and-rules/); [AZB & Partners](https://www.azbpartners.com/bank/indias-digital-personal-data-protection-act-phased-rollout-and-key-compliance-milestones/)
- Section 7(i) allows processing without consent "for the purposes of employment" and to protect the employer from loss or liability, for example corporate espionage or trade secrets. The term "employment purpose" is undefined, and commentators disagree on how broad it is. Taxmann dates the legitimate-use provisions to 13 May 2027. — [Bar & Bench (NovoJuris)](https://www.barandbench.com/view-point/navigating-legitimate-use-exemption-employee-data-digital-personal-data-protection-act-2023); [Chambers](https://chambers.com/articles/navigating-the-legitimate-use-exemption-for-employee-data-under-the-digital-personal-data-protection); [Taxmann](https://www.taxmann.com/post/blog/legitimate-uses-section-7-dpdp-act)
- Section 8(3) imposes an accuracy, completeness and consistency duty on data used in decisions affecting the data principal. — [DPDP Act 2023](https://www.meity.gov.in/writereaddata/files/Digital%20Personal%20Data%20Protection%20Act%202023.pdf) (not re-fetched)

### Inferences
- For an India-only workforce the EU AI Act is probably not binding, since output is not used in the EU. It is still the most detailed benchmark for logging, oversight, worker notice and explanation.
- A human-authored, deterministic leave or overtime engine probably falls outside the AI Act's "AI system" definition under Recital 12.
- An LLM that decides eligibility, ranks, or allocates tasks would plausibly be an Annex III point 4 system. An Ask HR assistant that only quotes engine values might fit Art. 6(3) (a narrow or preparatory task), but this is untested.
- Under DPDP, the s.7(i) employment ground likely covers leave and overtime processing without consent. Sending employee data to an external LLM provider adds processor and transfer considerations, and s.8(3) consistency is easier to evidence with deterministic rules plus decision logs.

### Gaps
- I did not check the Official Journal text of Regulation (EU) 2026/1744. The number and dates come from secondary sources.
- I did not verify whether the final Omnibus text changed Art. 6(3) or the registration duties.
- I did not search Indian AI-specific guidance (for example MeitY's Nov 2025 AI governance guidelines) or any Indian labour-law rules on automated HR decisions.
- The exact text of s.7(i) and s.8(3) is from background knowledge, not re-fetched.

## 6. How the team's current approach compares, and the next steps the evidence points to

### Takeaway
The current approach matches the best-supported practices: a domain-by-domain move, a characterisation (golden parity) fixture, a read-only rules view first, and an assistant that quotes deterministic rule values. The main gaps against the evidence are:
- no live shadow comparison yet
- no population dry run for rule changes
- no maker-checker or effective-dated release flow
- parity measured against old code rather than against real historical outcomes or the policy text

### Cited Findings
- Incremental displacement beats big-bang and feature-parity approaches. — [Patterns of Legacy Displacement](https://martinfowler.com/articles/patterns-legacy-displacement/)
- Shadow-compare on live traffic, serving the old result and sampling a small share of users (0.5% at GitHub). — [GitHub merge-ort](https://github.blog/engineering/infrastructure/scaling-merge-ort-across-github)
- Observe-before-enforce with population audits. — [Google Cloud Policy Controller](https://docs.cloud.google.com/kubernetes-engine/policy-controller/docs/how-to/auditing-constraints)
- Grade rules against independent real-outcome records across law versions, not only against reference code. — [arXiv 2611.24055](https://arxiv.org/pdf/2611.24055)
- Simplify and standardise rules before automating; bound the period of running two systems. — [OAG Canada 2026](https://www.canada.ca/en/auditor-general/our-work/audit-reports/auditor-general-report-2026-modernizing-pay-system.html)
- Human review of any LLM-drafted rule. — [Beeck Center / DBN 2025](https://digitalgovernmenthub.org/library/ai-powered-rules-as-code-experiments-with-public-benefits-policy-summary-key-takeaways/)

### Inferences
Suggested next steps, in order:
1. **Shadow mode in the BFF adapter.** For leave and overtime, call both the old code path and the engine, return the old result, and log mismatches by rule ID with no personal data. Exit criterion: N weeks or N thousand decisions with zero unexplained mismatches, then flip a per-decision flag, plant by plant, simplest plant first.
2. **Grow the golden file from production.** Add every shadow mismatch and every HR-confirmed outcome as a new case. Add a second fixture built from historical approved and rejected requests, to catch places where the old code itself diverged from policy.
3. **Dry run as a Studio feature.** For a proposed rule edit, re-evaluate the current population and open requests, and show counts plus sample diffs before approval.
4. **Maker-checker plus effective dating.** Rule versions carry `effective_from`, an author and an approver. Decisions record the rule version. Rollback re-points to the previous version.
5. **Ask HR guardrails.** Answers carry the rule ID, value and effective date. When no rule matches, the assistant says so and routes to HR. Keep a regression set of HR questions checked against engine outputs, because LLM output varies run to run.
6. **LLM use as authoring help only.** Draft rule changes from HR circulars and propose edge-case tests. Both must pass the golden and shadow harness and human approval. Never let the LLM decide entitlements.
7. **Clean up the transitional pieces** (old code path, shadow harness, release flags) once each domain is cut over, to avoid toggle debt.

### Gaps
- I found no published HR-specific (leave or overtime) rules-engine migration with shadow-mode metrics to benchmark against.
- I found no evidence on how often HR policy owners at large Indian manufacturers take on rule-approval roles in practice.
