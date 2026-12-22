# Policy platform: system design

Draft 1, 22 Dec 2026. For refinement with the owner and IT.

This is the text the design is edited in. The version to read and present is the deck beside it: `policy-platform-design.html` and `policy-platform-design.pdf`, which say the same thing with diagrams. Change this file first, then the deck.

## 1. The aim
Every policy the company has is kept in one place, and every application asks that place instead of holding its own rules. An application sends a question ("can this person take 3 days of casual leave from 4 Jan?") and gets an answer with its reason. When a policy changes, it changes once and every application follows.

Three things come with that:
- **Policy services** that applications call, built on the policy rule engine.
- **Access control** on those services: which application may call which service, and on whose behalf.
- **Analytics**: who consumes which service, how often it succeeds or fails, and what the policies themselves are answering.

## 2. What the owner decided (22 Dec 2026)
| Question | Decision |
|---|---|
| Where a person's details come from | The platform looks them up from the HR master. An application sends only an employee ID. |
| Who calls | Employee and manager apps, HR back office and payroll in bulk, and shop-floor systems that need an answer live. Not outside parties for now. |
| Who writes policies | Central HR owns global policies and sets limits. Business unit or plant HR writes local policies inside those limits. Each has a maker and a checker. |
| First areas | Leave, attendance, shifts and overtime; travel, claims and allowances; benefits and welfare; joining to exit. |
| If the service can't be reached | It depends on the policy. Strict ones block. Everyday ones use the last known answer for a short time. |
| Calculations | Rules, checks and simple maths. Pay calculations stay in payroll. |
| What is recorded | The application, the policy and rule, the result and the time taken. Never the person. |
| Hosting | The rule engine on premise. The services on MuleSoft, reachable by cloud-hosted applications too. |

## 3. The whole picture

```mermaid
flowchart TB
  subgraph Callers
    A1["Employee and manager apps<br/>One App, Ask HR, WhatsApp, kiosk"]
    A2["HR back office and payroll<br/>bulk runs"]
    A3["Shop-floor systems<br/>attendance, gate, canteen, transport"]
  end
  subgraph Mule["MuleSoft: the one front door"]
    G["API Manager<br/>which app, which service, how often"]
    X["Experience APIs<br/>one per kind of caller"]
    P["Policy services<br/>leave and time · travel and claims · benefits · joining to exit · access"]
    S["System APIs<br/>engine · employee facts · reporting lines"]
  end
  subgraph Prem["On premise"]
    E["Policy rule engine<br/>decide · check · overview · access"]
    R[("Rule store<br/>releases and versions")]
    ST["Policy studio<br/>maker, checker, impact"]
    L[("Decision log<br/>no person")]
  end
  HR[("HR master and reporting lines")]
  AN["Analytics<br/>who uses what · success and failure"]
  A1 --> G
  A2 --> G
  A3 --> G
  G --> X --> P --> S
  S --> E
  S --> HR
  E --> R
  ST --> R
  E --> L
  G --> AN
  L --> AN
```

Read from top to bottom:
1. **Callers** never talk to the engine directly. They call MuleSoft.
2. **MuleSoft** checks who is calling, fetches the person's details, asks the engine, and returns the answer. It holds no policy logic of its own: no rule is ever written in a MuleSoft flow.
3. **The engine** decides. It is the only place a policy is evaluated.
4. **The studio** is where HR writes, checks, approves and releases policies.
5. **Analytics** joins what MuleSoft saw (calls) with what the engine decided (answers).

## 4. How policies are modelled, so that every scenario fits

### 4.1 What a rule can depend on
A rule reads facts about a person and about the request. These are the facts the platform must be able to supply:

| Fact | Examples | Source |
|---|---|---|
| Employee category | Regular, associate (shop floor), new joinee; others to confirm (trainee, apprentice, contract) | HR master |
| Organisation | Business unit, vertical, division, department | HR master |
| Place | Plant or office, and its state (for laws that differ by state) | HR master |
| Level | Level, level group, designation | HR master |
| Service | Date of joining, years of service, probation or confirmed | HR master |
| Work pattern | Shift, kind of work | HR master, attendance |
| Agreement | Which settlement or standing order covers the person | HR master |
| The request | Leave type, dates, days, amount, city class | The calling application |

A new fact is added as data. A rule can only use a fact once the platform can supply it, so no rule silently answers nobody.

### 4.2 Global and local, in four layers
Every policy is one page. The layers on it are:

1. **Law.** A limit that always holds, by country or state. Nothing below can cross it.
2. **Global company policy.** The usual answer for everyone. Owned by central HR.
3. **Local policy.** An exception for a business unit, plant, category or level. It says only what it changes. It includes some people and can exclude others. Owned by local HR, inside limits that central HR sets.
4. **Settlement.** A guarantee for the people an agreement covers, such as associates at a plant. Nothing can give them less.

When several rules fit one person, the most specific wins, in the company's order: business unit, vertical, division, department, plant, level. Two rules that would tie are refused when they are written, not discovered later.

### 4.3 Time
Every rule has a start date and versions. A released version is never edited. A future change is entered today and starts on its date. Any answer can be asked "as of" a past or future day, so a dispute about March is answered with March's rules.

### 4.4 The kinds of question a service answers
| Kind | Example | Returns |
|---|---|---|
| Lookup | How many days of privilege leave a year? | The value, the rule, the reason |
| Eligibility | Can this person claim overtime? | Yes or no, and why |
| Validation | Does this leave request meet the policy? | Passes or not, with each blocker in words |
| Limit | What is the hotel limit for this trip? | The amount, and what set it |
| Approval route | Who approves this claim, in order? | The steps |
| Simple calculation | Leave for someone who joined in August | The worked figure and how |
| Overview | Everything that applies to this person | All policies, in words |
| Explain | Why was this refused? | The rule, version and source document |
| Access | May this manager see this record? | Yes or no, and why |

Three answers are never confused: **no** (the policy forbids it), **can't say** (a fact is missing, and the answer names it), and **no rule covers this**. None of them is guessed.

### 4.5 One-off exceptions
"Any deviation needs the approval of the Head of HR" is not a rule about a group. The engine answers with the limit and with who may approve a deviation. The approval itself is recorded in the application or the HR system, not as a policy.

## 5. Policy catalogue to cover
A checklist of what a manufacturing company usually has. Each line becomes one or more policy pages.

- **Leave:** types (privilege, casual, sick, maternity, paternity, bereavement, compensatory, special, without pay), days a year, accrual and pro-rata for joiners, carry forward, encashment, most days at a time, notice, clubbing, weekends inside leave, plant shutdown.
- **Attendance and shifts:** holidays by location, weekly offs, shift patterns, shift change and swap, late coming and half days, regularisation, short leave and gate pass, night shift rules, shift allowance.
- **Overtime:** who is eligible, caps by day and quarter, approval, compensatory off.
- **Travel and claims:** class of travel, hotel limits by city, daily allowance, local conveyance, advances, time to submit, foreign travel, approval by amount.
- **Allowances and reimbursements:** mobile, fuel and vehicle, relocation, education.
- **Benefits and welfare:** loans and advances, medical cover, canteen, transport and routes, uniform and safety gear, housing, long service awards, provident fund withdrawal purposes.
- **Joining to exit:** probation and confirmation, transfer, promotion and increment eligibility, internal job posting, notice period, separation and clearance, retirement, rehire.
- **Access:** who may see or do what with whose data (already in the engine).

## 6. The services

### 6.1 Three layers on MuleSoft
- **System APIs** wrap what exists: the policy engine, the employee facts (HR master), and reporting lines.
- **Policy services** (process APIs), one per area: leave and time, travel and claims, benefits, joining to exit, access. Each takes an employee ID and a request, fetches the person's facts, asks the engine, and returns the answer. Example operations:
  - `GET  /leave/entitlements?employeeId=…&asOf=…`
  - `POST /leave/requests/validate`
  - `POST /travel/claims/validate`
  - `GET  /people/{employeeId}/policies` (everything that applies)
  - `POST /policy/ask` (any policy by its ID, so a new policy needs no new endpoint)
- **Experience APIs**, one per kind of caller, shaped for it: employee apps, back office, shop floor.

### 6.2 Every answer has the same shape
The value; the rule, its version and dates; the reason in words; the source document; what is missing, if anything; an ID for the decision; how long the answer may be reused; and whether the policy is strict or tolerant (section 8).

### 6.3 Three ways of calling
| Caller | How | Target |
|---|---|---|
| Employee and manager apps | One question at a time, live | Answer in well under a second |
| Back office and payroll | A batch: many employees and questions submitted as a job, results collected when ready | Tens of thousands of people in minutes |
| Shop floor | Live, with answers that may be reused for a set time, held close to the plant | Works through a short network break |

## 7. Access control

**Level 1: which application may call which service.** Each application registers in MuleSoft and gets its own credentials. It is granted specific services (a payroll run can call bulk services; a kiosk cannot). Limits on how often it may call are set per application. Unregistered callers are refused at the door.

**Level 2: on whose behalf.** When a person is signed in, the application passes their sign-on token. The access service then decides whether that person may ask about that employee: themselves, people who report to them, or people in the HR scope assigned to them. A manager in another business unit can approve a request and see only that request.

**Level 3: who may change policies.** Maker and checker roles in the studio, scoped by area and by business unit or plant. Local HR can write only for its own scope and only inside central limits. Nobody approves their own change.

Access rules are themselves policies in the engine: dated, tested and approved the same way.

## 8. When the service can't be reached
Each policy is marked **strict** or **tolerant**.
- **Strict** (money, approvals, access): no answer means the action is blocked, with a message to try again.
- **Tolerant** (shift, canteen, transport and similar everyday rules): the last known answer may be used until its reuse time runs out, and is marked as such.

The engine itself never guesses: if its rules fail their own tests, it refuses to start.

## 9. Analytics

Two sources, joined by the decision ID:
- **MuleSoft** records every call: which application, which service and operation, success or failure, time taken.
- **The engine** records every decision: which policy, rule and version, and the outcome. Never the person.

What the dashboards show:
- **Who consumes what:** calls by application and service, by day and hour.
- **Success and failure, in four kinds that must stay separate:** the call failed (technical); the policy said no; the engine couldn't say (missing facts); no rule covers it.
- **Policy health:** most refused policies, facts most often missing, rules that never decide anything, policies with no source document.
- **Adoption:** which applications still hold their own rules, and how closely the engine matches the old system during trial runs.
- **Change:** what was released, by whom, and what it affected.

A disputed answer is traced from the application's own record, through the decision ID, to the exact rule and version.

## 10. Who owns what
- **Central HR** owns global policies, the limits local policies must stay inside, and the list of facts.
- **Local HR** (business unit or plant) owns its exceptions.
- **Every change** goes: draft, engine checks, impact on real headcount, approval by a checker from the owning group, release on a date. Rollback makes a new release.
- **Applications are told** when a policy is released, so caches clear on the day.

## 11. Where it runs
- **On premise:** the engine (at least two copies, so one can fail), the rule store, the studio, the decision log.
- **MuleSoft:** all services, the application registry, limits and call analytics. Cloud-hosted applications reach the services through MuleSoft; nothing reaches the engine directly.
- **Open for IT:** which MuleSoft set-up is used (runtime on premise, in MuleSoft's cloud with a private link, or both), and where the HR master is read from.

## 12. Privacy
- The platform looks a person up by ID; the engine sees only attributes, never a name.
- Logs and analytics hold no person.
- Sensitive facts are used only by the policies that need them, and are listed.

## 13. What exists today, and what is to be built
| Piece | Today |
|---|---|
| Rule engine: dated rules, most specific wins, limits, include and exclude, tests in every rule | Built |
| Decide, validate, overview, access, explain | Built |
| Maker and checker, releases, rollback | Built in the service; the console shows it |
| Reading a policy document into rules | Built |
| Decision log without the person; trial runs against the old system | Built |
| Employee facts looked up by ID | To build |
| MuleSoft services, application registry, limits | To build |
| Bulk service | To build |
| Strict and tolerant marking, reuse time on answers | To build |
| Central and local authoring scopes | To build |
| Shop-floor resilience | To build |
| Analytics dashboards | To build |
| A database that survives a server failure (the store is a single file today) | To build |

## 14. Suggested order
1. **Foundation:** employee facts by ID, the engine behind MuleSoft, application registration, call and decision records.
2. **Leave, attendance, shifts and overtime**, run beside the current system until the answers match, then switched over.
3. **Travel, claims and allowances.**
4. **Benefits and welfare.**
5. **Joining to exit.**

Access control and analytics grow with each step rather than coming last.

## 15. Still to settle
1. The full list of employee categories, and what makes someone a "new joinee" (probation, a number of months, or a separate category).
2. Which settlements and standing orders exist, and which plants and categories they cover.
3. Which system is the HR master, and where reporting lines come from.
4. How MuleSoft is deployed today, and whether shop-floor systems can reach it during a network break.
5. Rough volumes: employees, applications, and the busiest moment (shift change, month end).
6. Who the central and local policy owners are.
7. Whether reasons are needed in Hindi and Gujarati as well as English.
