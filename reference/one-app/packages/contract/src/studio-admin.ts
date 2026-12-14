// The Studio API (/v1/studio/*): what admins' Studio app sends and gets. The
// documents' own shapes live in @one/blocks, which Studio imports to draw its
// forms and check them as you type; here a body is just JSON, and the server
// checks it again (docs/studio/PLAN.md, phase 2).
import { z } from "zod";
import { IsoDate, IsoDateTime, Language } from "./common.ts";
import { AskHrAnswer } from "./services.ts";

// ---- Who may do what (phase 4). Studio's own members list for now; access
// scopes from the shared policy engine later (D10). ----

export const StudioRole = z.enum(["viewer", "author", "reviewer", "publisher", "admin"]);
export type StudioRole = z.infer<typeof StudioRole>;
/** Areas scope a member: "content" is announcements and Home, "services" the service list. */
export const StudioArea = z.enum(["content", "layouts", "services", "audiences", "answers"]);
export type StudioArea = z.infer<typeof StudioArea>;
export const StudioAreas = z.union([z.literal("all"), z.array(StudioArea).min(1)]);
export type StudioAreas = z.infer<typeof StudioAreas>;

/** What this person may do somewhere in Studio; each document and change set says what applies to it. */
export const StudioAbilities = z.object({
  edit: z.boolean(),
  requestReview: z.boolean(),
  comment: z.boolean(),
  review: z.boolean(),
  publish: z.boolean(),
  rollback: z.boolean(),
  audit: z.boolean(),
  manageMembers: z.boolean(),
});
export type StudioAbilities = z.infer<typeof StudioAbilities>;

export const StudioMe = z.object({
  name: z.string(),
  initials: z.string(),
  role: StudioRole,
  roleLabel: z.string(),
  areas: StudioAreas,
  can: StudioAbilities,
  appName: z.string(),
  languages: z.array(Language),
  /** Words always capitalised (company, plants, systems), so Studio's lint matches the server's. */
  properNouns: z.array(z.string()),
});
export type StudioMe = z.infer<typeof StudioMe>;

export const StudioIssue = z.object({
  docId: z.string(),
  path: z.string(),
  code: z.string(),
  message: z.string(),
  severity: z.enum(["error", "warning"]),
});
export type StudioIssue = z.infer<typeof StudioIssue>;

export const StudioDocType = z.enum(["catalogue.services", "entry.announcement", "audience", "screen.home", "screen.home.layout", "screen.services", "entry.answer"]);
export type StudioDocType = z.infer<typeof StudioDocType>;

/** The change set a document is in, while it is in one. */
export const ChangeSetState = z.enum(["in_review", "changes_requested", "approved", "scheduled", "published", "withdrawn"]);
export type ChangeSetState = z.infer<typeof ChangeSetState>;
export const ChangeSetRef = z.object({ id: z.string(), title: z.string(), state: ChangeSetState });
export type ChangeSetRef = z.infer<typeof ChangeSetRef>;

export const StudioDocSummary = z.object({
  id: z.string(),
  type: StudioDocType,
  name: z.string(),
  /** The revision in the live release; null if it has never gone live. */
  liveRev: z.number().int().nullable(),
  /** True when there are saved changes that aren't live yet. */
  hasDraft: z.boolean(),
  updatedAt: IsoDateTime,
  updatedBy: z.string().nullable(), // a name
  archived: z.boolean(),
  area: StudioArea,
  /** In a change set that is waiting for review, approved or scheduled: it can't change until it's sent back or withdrawn. */
  changeSet: ChangeSetRef.nullable(),
  /** This person may change it now: their role and area allow it, and it isn't locked in review. */
  editable: z.boolean(),
});
export type StudioDocSummary = z.infer<typeof StudioDocSummary>;

export const StudioDocList = z.object({ docs: z.array(StudioDocSummary) });
export type StudioDocList = z.infer<typeof StudioDocList>;

export const StudioDoc = StudioDocSummary.extend({
  body: z.record(z.string(), z.unknown()),
  /** Send it back with the next save; a save on an older one is refused (409). */
  draftRev: z.number().int().nonnegative(),
  issues: z.array(StudioIssue),
});
export type StudioDoc = z.infer<typeof StudioDoc>;

const DocId = z.string().regex(/^[a-z0-9][a-z0-9.-]{1,60}$/, "Use lower-case letters, digits and hyphens.");

export const CreateStudioDocRequest = z.object({
  type: StudioDocType,
  id: DocId,
  name: z.string().trim().min(2).max(80),
  body: z.record(z.string(), z.unknown()),
});
export type CreateStudioDocRequest = z.infer<typeof CreateStudioDocRequest>;

export const SaveDraftRequest = z.object({
  draftRev: z.number().int().nonnegative(),
  name: z.string().trim().min(2).max(80).optional(),
  body: z.record(z.string(), z.unknown()),
});
export type SaveDraftRequest = z.infer<typeof SaveDraftRequest>;

export const SaveDraftResult = z.object({
  draftRev: z.number().int(),
  hasDraft: z.boolean(),
  updatedAt: IsoDateTime,
  issues: z.array(StudioIssue),
});
export type SaveDraftResult = z.infer<typeof SaveDraftResult>;

export const StudioRevision = z.object({ rev: z.number().int(), createdAt: IsoDateTime, by: z.string() });
export const StudioRevisionList = z.object({ revisions: z.array(StudioRevision) });
export type StudioRevisionList = z.infer<typeof StudioRevisionList>;

export const ReleaseInfo = z.object({
  id: z.string(),
  seq: z.number().int(),
  createdAt: IsoDateTime,
  by: z.string(), // a name
  /** Who approved it; null for the first release and rollbacks. */
  approvedBy: z.string().nullable(),
  kind: z.enum(["publish", "rollback", "setup"]),
  note: z.string(),
  docs: z.number().int(),
  live: z.boolean(),
  changeSetId: z.string().nullable(),
});
export type ReleaseInfo = z.infer<typeof ReleaseInfo>;

export const ReleaseList = z.object({ releases: z.array(ReleaseInfo) });
export type ReleaseList = z.infer<typeof ReleaseList>;

/** Unpublished changes not yet in a change set, checked together as they would go live. */
export const StudioValidation = z.object({
  changed: z.array(StudioDocSummary),
  issues: z.array(StudioIssue),
  /** No errors, and this person may ask for a review of every change listed. */
  canRequestReview: z.boolean(),
  /** Change sets waiting for this person: to review, or approved and theirs to publish. */
  waitingForMe: z.number().int().nonnegative(),
});
export type StudioValidation = z.infer<typeof StudioValidation>;

export const StudioPublishResult = z.object({
  release: ReleaseInfo.nullable(),
  issues: z.array(StudioIssue),
});
export type StudioPublishResult = z.infer<typeof StudioPublishResult>;

// ---- Change sets: maker-checker (phase 4) ----

/** One field that differs, in words: "Title (Hindi)", from what it was to what it becomes. */
export const FieldChange = z.object({
  path: z.string(),
  label: z.string(),
  kind: z.enum(["changed", "added", "removed", "moved"]),
  before: z.string().nullable(),
  after: z.string().nullable(),
});
export type FieldChange = z.infer<typeof FieldChange>;
export const DocChange = z.object({
  docId: z.string(),
  name: z.string(),
  type: StudioDocType,
  kind: z.enum(["added", "changed", "removed"]),
  fields: z.array(FieldChange),
});
export type DocChange = z.infer<typeof DocChange>;

export const ChangeSetSummary = z.object({
  id: z.string(),
  title: z.string(),
  state: ChangeSetState,
  by: z.string(), // a name
  reviewer: z.string(), // a name
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
  /** When it should go live; null for as soon as it's approved. */
  goLiveAt: IsoDateTime.nullable(),
  docs: z.number().int(),
  releaseSeq: z.number().int().nullable(),
  mine: z.boolean(),
  /** Waiting for this person: theirs to review, or approved and theirs to publish. */
  waitingForMe: z.boolean(),
});
export type ChangeSetSummary = z.infer<typeof ChangeSetSummary>;
export const ChangeSetList = z.object({ changeSets: z.array(ChangeSetSummary) });
export type ChangeSetList = z.infer<typeof ChangeSetList>;

export const ChangeSetComment = z.object({
  id: z.string(),
  /** Empty for a comment on the whole change set (such as "please change this"). */
  docId: z.string(),
  path: z.string(),
  body: z.string(),
  by: z.string(), // a name
  at: IsoDateTime,
});
export type ChangeSetComment = z.infer<typeof ChangeSetComment>;

export const ChangeSetDetail = ChangeSetSummary.extend({
  changes: z.array(DocChange),
  docIds: z.array(z.string()),
  comments: z.array(ChangeSetComment),
  issues: z.array(StudioIssue),
  /** Everyone who changed something in it; none of them can approve it. */
  makers: z.array(z.string()),
  /** What this person can do to it now. */
  allowed: z.object({
    approve: z.boolean(),
    /** Approve, and publish (or schedule) in the same step. */
    approveAndPublish: z.boolean(),
    requestChanges: z.boolean(),
    publish: z.boolean(),
    unschedule: z.boolean(),
    resubmit: z.boolean(),
    withdraw: z.boolean(),
    comment: z.boolean(),
  }),
  /** Why this person can't approve, when they can review in general. */
  cantApprove: z.string().nullable(),
  history: z.array(z.object({ at: IsoDateTime, label: z.string() })),
});
export type ChangeSetDetail = z.infer<typeof ChangeSetDetail>;

export const Reviewer = z.object({ employeeId: z.string(), name: z.string(), role: z.string() });
export type Reviewer = z.infer<typeof Reviewer>;
export const ReviewerList = z.object({ reviewers: z.array(Reviewer) });
export type ReviewerList = z.infer<typeof ReviewerList>;

export const RequestReviewRequest = z.object({
  docIds: z.array(z.string().min(1)).min(1).max(50),
  title: z.string().trim().min(3).max(80),
  reviewerId: z.string().min(1),
  goLiveAt: IsoDateTime.nullable().default(null),
});
export type RequestReviewRequest = z.input<typeof RequestReviewRequest>;

export const ReviewDecisionRequest = z.object({
  decision: z.enum(["approve", "request_changes"]),
  note: z.string().trim().max(500).optional(),
  /** With approve, by a publisher: publish (or schedule) at once. */
  publish: z.boolean().default(false),
});
export type ReviewDecisionRequest = z.input<typeof ReviewDecisionRequest>;

export const ChangeSetPublishRequest = z.object({
  /** "now" goes live at once, even if a later time was asked for. */
  when: z.enum(["now", "as_planned"]).default("as_planned"),
});
export type ChangeSetPublishRequest = z.input<typeof ChangeSetPublishRequest>;

export const ChangeSetResult = z.object({
  changeSet: ChangeSetDetail.nullable(),
  release: ReleaseInfo.nullable(),
  issues: z.array(StudioIssue),
});
export type ChangeSetResult = z.infer<typeof ChangeSetResult>;

export const AddCommentRequest = z.object({
  docId: z.string().max(80).default(""),
  path: z.string().max(200).default(""),
  body: z.string().trim().min(1).max(500),
});
export type AddCommentRequest = z.input<typeof AddCommentRequest>;

// ---- Release history and rollback ----

export const ReleaseDetail = z.object({
  release: ReleaseInfo,
  /** What changed against the release before it. */
  changes: z.array(DocChange),
  canRollBack: z.boolean(),
});
export type ReleaseDetail = z.infer<typeof ReleaseDetail>;

export const RollbackRequest = z.object({ note: z.string().trim().max(200).optional() });
export type RollbackRequest = z.input<typeof RollbackRequest>;

// ---- Audit log ----

export const AuditEntry = z.object({
  id: z.number().int(),
  at: IsoDateTime,
  who: z.string(), // a name
  action: z.string(),
  /** Plain words: "Asked for review". */
  actionLabel: z.string(),
  target: z.string(),
  /** The document, change set or release, by name. */
  targetLabel: z.string(),
  detail: z.string(),
});
export type AuditEntry = z.infer<typeof AuditEntry>;
export const AuditList = z.object({ entries: z.array(AuditEntry), more: z.boolean() });
export type AuditList = z.infer<typeof AuditList>;

// ---- Members (admins) ----

export const StudioMemberInfo = z.object({
  employeeId: z.string(),
  name: z.string(),
  designation: z.string(),
  role: StudioRole,
  areas: StudioAreas,
  you: z.boolean(),
});
export type StudioMemberInfo = z.infer<typeof StudioMemberInfo>;
export const StudioMemberList = z.object({ members: z.array(StudioMemberInfo) });
export type StudioMemberList = z.infer<typeof StudioMemberList>;
export const SetMemberRequest = z.object({
  /** Staff ID. */
  employeeId: z.string().trim().min(1).max(40),
  role: StudioRole,
  areas: StudioAreas,
});
export type SetMemberRequest = z.infer<typeof SetMemberRequest>;

// ---- Preview (phase 3): the real app, showing unpublished changes ----

/** Someone to preview as: a sample person from the demo personas, never a real employee's records. */
export const PreviewPerson = z.object({ employeeId: z.string(), name: z.string(), label: z.string(), where: z.string() });
export type PreviewPerson = z.infer<typeof PreviewPerson>;
export const PreviewPeople = z.object({ people: z.array(PreviewPerson) });
export type PreviewPeople = z.infer<typeof PreviewPeople>;

export const StudioPreviewRequest = z.object({
  /** The documents whose drafts the preview shows on top of what is live. */
  docIds: z.array(z.string().min(1)).max(50),
  viewAs: z.string().min(1),
  language: Language,
});
export type StudioPreviewRequest = z.infer<typeof StudioPreviewRequest>;

/** A read-only sign-in for the app, for 30 minutes, for these drafts and this person. */
export const StudioPreviewToken = z.object({ token: z.string(), expiresAt: IsoDateTime, viewAs: PreviewPerson });
export type StudioPreviewToken = z.infer<typeof StudioPreviewToken>;

/** What the app's preview bar says, asked with the preview token. */
export const PreviewStatus = z.object({
  name: z.string(),
  language: Language,
  expiresAt: IsoDateTime,
  /** False when the drafts have a problem to fix, so the preview shows what is live. */
  applied: z.boolean(),
  problems: z.number().int().nonnegative(),
});
export type PreviewStatus = z.infer<typeof PreviewStatus>;

// --- Home layouts (phase 5) ---

/** One Home layout in Studio's list: who gets it, and which sample people get it today. */
export const HomeLayoutSummary = z.object({
  id: z.string(),
  name: z.string(),
  order: z.number().int(),
  /** The audience's name; null for everyone the other layouts don't catch. */
  audience: z.string().nullable(),
  /** Sample people (the preview personas) whose Home this is in what's live now. */
  people: z.array(z.object({ employeeId: z.string(), name: z.string() })),
  cards: z.number().int(),
  quickActions: z.number().int(),
  doc: StudioDocSummary,
});
export type HomeLayoutSummary = z.infer<typeof HomeLayoutSummary>;

/** A quick action an admin can put on Home, with this tenant's words. */
export const HomeActionChoice = z.object({ id: z.string(), label: z.string(), icon: z.string() });
export type HomeActionChoice = z.infer<typeof HomeActionChoice>;

export const HomeLayoutList = z.object({ layouts: z.array(HomeLayoutSummary), actions: z.array(HomeActionChoice) });
export type HomeLayoutList = z.infer<typeof HomeLayoutList>;

// --- Audiences (phase 6) ---

/** A rule on people attributes; the full shape and its checks are `AudienceMatch` in @one/blocks. */
export const AudienceRule = z.object({
  all: z.array(z.object({ attribute: z.string(), op: z.enum(["in", "notIn"]), values: z.array(z.string().min(1)).min(1).max(100) })).min(1).max(12),
});
export type AudienceRule = z.infer<typeof AudienceRule>;

/** How many people a rule matches today, and at which sites. A group smaller than `fewerThan` shows as null, so no one can be picked out; 0 is shown. */
export const AudienceHeadcount = z.object({
  total: z.number().int().nonnegative().nullable(),
  fewerThan: z.number().int().positive(),
  /** Sites with people in it, largest first. Small sites are pooled into one row with `siteId` "other". */
  bySite: z.array(z.object({ siteId: z.string(), name: z.string(), count: z.number().int().nonnegative().nullable() })),
  /** Today in Indian time, YYYY-MM-DD: time at the company is counted to this day. */
  asOf: IsoDate,
});
export type AudienceHeadcount = z.infer<typeof AudienceHeadcount>;

export const AudienceCountRequest = z.object({ match: AudienceRule });
export type AudienceCountRequest = z.infer<typeof AudienceCountRequest>;

/** One attribute an audience can ask about, with the values people have (labels from the tenant). */
export const AudienceAttribute = z.object({
  id: z.string(),
  label: z.string(),
  values: z.array(z.object({ value: z.string(), label: z.string() })),
});
export const AudienceAttributeList = z.object({ attributes: z.array(AudienceAttribute) });
export type AudienceAttributeList = z.infer<typeof AudienceAttributeList>;

/** One place that uses an audience: the document, and where in it. */
export const AudienceUse = z.object({
  docId: z.string(),
  docType: StudioDocType,
  docName: z.string(),
  /** "Cards › Shift timings", "Who gets this Home". */
  where: z.string(),
  /** In what's live now; false when only a saved draft uses it. */
  live: z.boolean(),
});
export type AudienceUse = z.infer<typeof AudienceUse>;

export const AudienceSummary = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  /** The rule in words: "Site is Manesar plant, and shift is Shift A". */
  rule: z.string(),
  headcount: AudienceHeadcount,
  uses: z.array(AudienceUse),
  doc: StudioDocSummary,
});
export type AudienceSummary = z.infer<typeof AudienceSummary>;

export const AudienceList = z.object({ audiences: z.array(AudienceSummary) });
export type AudienceList = z.infer<typeof AudienceList>;

/** A yes/no question of the Policy Engine a placement can be aimed at ("Can claim extra hours"), and the rules that answer it. */
export const StudioPolicyQuestion = z.object({ id: z.string(), title: z.string(), rules: z.array(z.object({ id: z.string(), title: z.string() })) });
export type StudioPolicyQuestion = z.infer<typeof StudioPolicyQuestion>;
export const StudioPolicyQuestionList = z.object({ questions: z.array(StudioPolicyQuestion) });
export type StudioPolicyQuestionList = z.infer<typeof StudioPolicyQuestionList>;

// ---- Ask HR answers (phase 8): rule values an answer can quote, and trying a question ----

/** A value of a Policy Engine rule an answer can quote: the token to put in the text, and in words what it is. */
export const StudioRuleValue = z.object({
  token: z.string(),
  label: z.string(),
  /** What it says today for someone the rule covers by default, such as "48"; null when the engine can't say. */
  today: z.string().nullable(),
});
export type StudioRuleValue = z.infer<typeof StudioRuleValue>;
export const StudioRuleValueList = z.object({ values: z.array(StudioRuleValue) });
export type StudioRuleValueList = z.infer<typeof StudioRuleValueList>;

// ---- Rules (read-only): the Policy Engine's rules, in words ----

/** One version of a rule: when it is in force, who it covers and what it gives, in words. */
export const StudioRuleVersion = z.object({
  version: z.number().int().positive(),
  from: IsoDate,
  until: IsoDate.nullable(),
  /** Against today: ended, in force, or still to come. */
  state: z.enum(["past", "now", "next"]),
  /** Its conditions in words ("Leave type is Casual leave"); empty means everyone the question is asked about. */
  appliesTo: z.array(z.string()),
  /** What it answers, in words ("Most days at a time: 3"). */
  gives: z.string(),
  reason: z.string(),
  approvedBy: z.string(),
  note: z.string().nullable(),
});
export type StudioRuleVersion = z.infer<typeof StudioRuleVersion>;

/** One of a rule's checks, in words: the engine refuses to load if any fails. */
export const StudioRuleCheck = z.object({
  name: z.string(),
  asOf: IsoDate,
  given: z.string(),
  expect: z.string(),
  /** Another rule that should decide it, or "No rule"; null when this rule should. */
  by: z.string().nullable(),
});
export type StudioRuleCheck = z.infer<typeof StudioRuleCheck>;

export const StudioRule = z.object({
  id: z.string(),
  title: z.string(),
  owner: z.string(),
  priority: z.number().int(),
  question: z.object({ id: z.string(), title: z.string(), yesNo: z.boolean() }),
  /** "Leave", "Extra hours", "Eligibility". */
  group: z.string(),
  versions: z.array(StudioRuleVersion),
  checks: z.array(StudioRuleCheck),
  /** How many people the version in force covers, by their attributes; null when it covers everyone asked about or none is in force. */
  covers: AudienceHeadcount.nullable(),
  /** Studio content that uses the rule's question: placements aimed at it, Ask HR answers that quote it. */
  uses: z.array(AudienceUse),
});
export type StudioRule = z.infer<typeof StudioRule>;

export const StudioRuleList = z.object({
  rules: z.array(StudioRule),
  /** Changes whenever any rule changes. */
  rulesetHash: z.string(),
  asOf: IsoDate,
});
export type StudioRuleList = z.infer<typeof StudioRuleList>;

/** Ask a question as someone would, with these answers' drafts on top of what is live. */
export const StudioAskTryRequest = z.object({
  query: z.string().trim().min(2).max(300),
  docIds: z.array(z.string().min(1)).max(50),
  viewAs: z.string().min(1),
});
export type StudioAskTryRequest = z.infer<typeof StudioAskTryRequest>;
export const StudioAskTry = z.object({
  answer: AskHrAnswer,
  /** The answer document that answered, or null when none did and the general reply was given. */
  answeredBy: z.string().nullable(),
});
export type StudioAskTry = z.infer<typeof StudioAskTry>;
