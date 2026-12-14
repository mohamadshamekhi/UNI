// Shapes returned by apps/api (v1). Keep in sync until the OpenAPI client is generated.

export type TenantStatus = "draft" | "active" | "suspended" | "archived";
export type MembershipStatus = "draft" | "pending_review" | "needs_revision" | "active" | "rejected" | "suspended" | "ended" | "author";
export type MembershipKind = "student" | "faculty" | "staff" | "guest";
export type ScopeType = "tenant" | "unit" | "unit_tree" | "case" | "paper_track";

export interface Me {
  id: string;
  fullName: string;
  mobile: string;
  email: string | null;
  isPlatformAdmin: boolean;
}

export interface MyMembership {
  id: string;
  kind: MembershipKind;
  status: MembershipStatus;
  tenantSlug: string;
  tenantNameFa: string;
}

export interface TenantSettings {
  calendar?: "jalali" | "gregorian";
  locale?: "fa" | "en";
  timezone?: string;
  branding?: { logoFileId?: string; primaryColor?: string; displayName?: string };
  passwordPolicy?: { minLength?: number };
  storageQuotaBytes?: number;
  membership?: { reapplyAfterDays?: number; revisionDeadlineDays?: number };
  retention?: { membershipDocsDays?: number };
}

export interface Tenant {
  id: string;
  slug: string;
  nameFa: string;
  nameEn: string | null;
  domain: string | null;
  status: TenantStatus;
  settings: TenantSettings;
  enabledModules: string[];
  createdAt: string;
  /** platform list only: headline counts */
  stats?: { activeMembers: number; pendingMembers: number; openCases: number };
}

export type PermissionMap = Record<string, { scopeType: ScopeType; scopeId: string | null }[]>;

export interface UnitType {
  id: string;
  key: string;
  nameFa: string;
  nameEn: string | null;
  isFacultyLevel: boolean;
}

export interface UnitNode {
  id: string;
  parentId: string | null;
  typeId: string;
  nameFa: string;
  nameEn: string | null;
  code: string | null;
  depth: number;
  status: "active" | "archived";
  children: UnitNode[];
}

export interface MembershipRow {
  id: string;
  kind: MembershipKind;
  status: MembershipStatus;
  memberNo: string | null;
  fullName: string;
  unitId: string | null;
  unitNameFa: string | null;
  submittedAt: string | null;
  revisionDeadline: string | null;
}

export interface MembershipEvent {
  id: string;
  occurredAt: string;
  actorUserId: string | null;
  type: string;
  fromStatus: string | null;
  toStatus: string | null;
  publicNote: string | null;
  internalNote: string | null;
  data: Record<string, unknown>;
}

export interface FileInfo {
  id: string;
  purpose: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  scanStatus: "pending" | "clean" | "infected" | "error" | "skipped";
  createdAt: string;
}

export interface MembershipDetail {
  id: string;
  kind: MembershipKind;
  status: MembershipStatus;
  memberNo: string | null;
  profile: Record<string, unknown>;
  reviewUnitId: string | null;
  revisionRequest: { fields: string[]; reason: string } | null;
  revisionDeadline: string | null;
  decisionReason: string | null;
  submittedAt: string | null;
  decidedAt: string | null;
  user: { id: string; fullName: string; mobile: string; email: string | null };
  units: { unitId: string; isPrimary: boolean }[];
  documents: FileInfo[];
  history: MembershipEvent[];
}

export interface Role {
  id: string;
  key: string;
  nameFa: string;
  nameEn: string | null;
  description: string | null;
  templateKey: string | null;
  permissions: string[];
}

export interface PermissionDef {
  code: string;
  module: string;
  description: string;
}

export interface Assignment {
  id: string;
  roleId: string;
  roleKey: string;
  roleNameFa: string;
  scopeType: ScopeType;
  scopeId: string | null;
  validFrom: string;
  validTo: string | null;
  revokedAt: string | null;
}

export interface AuditRow {
  id: string;
  seq: number;
  occurredAt: string;
  actorType: "user" | "system";
  actorUserId: string | null;
  actorName: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  before: unknown;
  after: unknown;
  result: "success" | "denied" | "error";
  reason: string | null;
  ip: string | null;
  requestId: string | null;
}

// ── workflow cases (phase 2) ────────────────────────────────────────────────

export type CaseStatusCategory = "draft" | "open" | "revising" | "success" | "failure" | "cancelled";

export interface FormFieldDef {
  key: string;
  type: "text" | "textarea" | "number" | "select" | "date" | "file" | "checkbox" | "member";
  label: string;
  required: boolean;
  options?: { value: string; label: string }[];
  visibility: "public" | "internal";
  eligibility?: { role: string; scope: "tenant" | "case_unit" | "case_unit_tree" };
  capacity?: { default: number };
  multiple?: boolean;
}

/** A member who may be chosen in a member field, with their current load (THS-02/04). */
export interface MemberCandidate {
  membership_id: string;
  full_name: string;
  unit_name: string | null;
  load: number;
  capacity: number | null;
  full: boolean;
}

export interface CaseStepRef {
  stepId: string;
  title: string;
}

interface CaseBase {
  id: string;
  title: string | null;
  requestType: string;
  workflowName: string;
  statusCategory: CaseStatusCategory;
  lockVersion: number;
  createdAt: string;
  closedAt: string | null;
  data: Record<string, unknown>;
  current: CaseStepRef[];
  labels: Record<string, string>;
  requestForm: FormFieldDef[];
  attachments: CaseAttachment[];
}

export interface CaseAttachment {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  scanStatus: string;
  createdAt: string;
  field: string | null;
}

export interface ApplicantCase extends CaseBase {
  view: "applicant";
  revisionTaskId: string | null;
  revision: { fields: string[]; dueAt: string | null } | null;
  waiting: { step: string; dueAt: string | null }[];
  canWithdraw: boolean;
  path: CaseStepRef[];
  history: { type: string; occurredAt: string; step: string | null; action: string | null; note: string | null }[];
}

export interface CaseTask {
  id: string;
  stepId: string;
  step: string;
  status: "open" | "done" | "cancelled";
  assigneeType: "role" | "membership" | "applicant";
  roleKey: string | null;
  scope: string | null;
  assigneeMembershipId: string | null;
  action: string | null;
  dueAt: string | null;
  overdueAt: string | null;
  escalatedAt: string | null;
  createdAt: string;
  completedAt: string | null;
  canAct: boolean;
}

export interface StaffCase extends CaseBase {
  view: "staff";
  similarTitles: { id: string; title: string; statusCategory: CaseStatusCategory; score: number }[];
  unitId: string | null;
  applicant: { fullName: string; memberNo: string | null; kind: MembershipKind } | null;
  internal: Record<string, unknown>;
  decisions: Record<string, string>;
  steps: { id: string; title: string; actions?: string[]; form?: FormFieldDef[]; returnsToApplicant?: string[] }[];
  tasks: CaseTask[];
  history: {
    type: string;
    occurredAt: string;
    stepId: string | null;
    step: string | null;
    action: string | null;
    toStep: string | null;
    actorName: string | null;
    publicNote: string | null;
    internalNote: string | null;
    form: Record<string, unknown> | null;
  }[];
}

export type CaseView = ApplicantCase | StaffCase;

export interface CaseListItem {
  id: string;
  title: string | null;
  requestType: string;
  statusCategory: CaseStatusCategory;
  currentSteps: string[];
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  workflowName: string;
  unitNameFa: string | null;
}

export interface CartableTask {
  id: string;
  caseId: string;
  stepId: string;
  step: string;
  assigneeType: "role" | "membership" | "applicant";
  caseTitle: string | null;
  requestType: string;
  statusCategory: CaseStatusCategory;
  workflowName: string;
  applicantName: string;
  unitNameFa: string | null;
  dueAt: string | null;
  overdue: boolean;
  createdAt: string;
}

export interface RequestType {
  requestType: string;
  nameFa: string;
  description: string | null;
  requestForm: FormFieldDef[];
}

export type ThesisStatus = "proposal" | "in_progress" | "defense_scheduled" | "defended" | "failed" | "cancelled";

export interface Thesis {
  id: string;
  caseId: string;
  titleFa: string;
  titleEn: string | null;
  degree: string | null;
  researchType: string | null;
  status: ThesisStatus;
  defenseAt: string | null;
  defensePlace: string | null;
  grade: number | null;
  gradeLabel: string | null;
  unitNameFa: string | null;
  student: { membershipId: string; fullName: string; memberNo: string | null };
  advisor: { membershipId: string; fullName: string } | null;
  coAdvisor: { membershipId: string; fullName: string } | null;
  reviewers: string[];
  createdAt: string;
  updatedAt: string;
  myRole?: "advisor" | "co_advisor" | "reviewer";
}

// ── papers (phase 4) ────────────────────────────────────────────────────────

export type ReviewMode = "open" | "single_blind" | "double_blind";
export type PaperStatus =
  | "draft"
  | "submitted"
  | "under_review"
  | "reviews_done"
  | "revision_requested"
  | "revised"
  | "accepted_conditional"
  | "accepted"
  | "rejected"
  | "withdrawn";
export type ReviewStatus = "invited" | "accepted" | "declined" | "submitted" | "cancelled";
export type Recommendation = "accept" | "accept_conditional" | "minor_revision" | "major_revision" | "reject";

export interface PaperTrack {
  id: string;
  nameFa: string;
  description: string | null;
  reviewMode: ReviewMode;
  maxRounds: number;
  reviewerDays: number;
  minReviewers: number;
  reviewerDownload: boolean;
  fileRules: PaperFileRules;
  active: boolean;
}

export type PaperFileFormat = "pdf" | "docx" | "xlsx" | "image";
export interface PaperExtraFile {
  key: string;
  label: string;
  hint?: string | null;
  formats: PaperFileFormat[];
  required: boolean;
}
/** What a paper of a track is sent with: the manuscript's formats and size, and further files. */
export interface PaperFileRules {
  formats: ("pdf" | "docx")[];
  maxMb: number | null;
  extras: PaperExtraFile[];
}
/** «مدیر محور»: a role assigned on one track */
export interface TrackManager {
  assignmentId: string;
  trackId: string;
  membershipId: string;
  fullName: string;
  roleName: string;
}
export type PaperExtraRef = { key: string; label: string; file: FileRef | null };

export interface FileRef {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  scanStatus: string;
}

interface PaperBase {
  id: string;
  trackingCode: string | null;
  title: string;
  "abstract": string | null; // quoted: tree-sitter-typescript misreads a bare `abstract` key as the modifier
  keywords: string[];
  degree: string;
  field: string | null;
  status: PaperStatus;
  round: number;
  reviewMode: ReviewMode;
  revisionDueAt: string | null;
  decision: string | null;
  decisionNote: string | null;
  lockVersion: number;
  trackName: string;
  /** conference (event) the paper was submitted to (EVT-11) */
  conference: ConferenceInfo | null;
  coAuthors: { fullName: string; membershipId?: string; affiliation?: string }[];
  conflicts: { membershipIds?: string[]; note?: string };
}

export interface AuthorPaper extends PaperBase {
  view: "author";
  submittedAt: string | null;
  canWithdraw: boolean;
  canRevise: boolean;
  fileRules: PaperFileRules;
  versions: { round: number; file: FileRef | null; extras: PaperExtraRef[]; responseLetter: string | null; responseFile: FileRef | null; createdAt: string | null }[];
  reviews: { round: number; reviewer: string; commentsToAuthor: string | null }[];
  history: { type: string; round: number; date: string | null; note: string | null; data: Record<string, unknown> }[];
}

export interface ReviewerPaperView {
  view: "reviewer";
  review: {
    id: string;
    status: ReviewStatus;
    round: number;
    alias: string;
    dueAt: string | null;
    recommendation: Recommendation | null;
    commentsToAuthor: string | null;
    confidentialComments: string | null;
    scores: Record<string, number>;
    canRespond: boolean;
    canSubmit: boolean;
  };
  paper: {
    title: string;
    "abstract": string | null;
    keywords: string[];
    degree: string;
    field: string | null;
    trackName: string;
    reviewMode: ReviewMode;
    closed: boolean;
    author: { fullName: string | null; coAuthors: string[] } | null;
  };
  manuscript: { fileId: string | null; name: string; sizeBytes: number; downloadAllowed: boolean; ready: boolean } | null;
  responseLetter: string | null;
  previousRounds: { round: number; recommendation: Recommendation | null; commentsToAuthor: string | null }[];
}

export interface ManagerReview {
  id: string;
  round: number;
  alias: string;
  reviewer:
    | { type: "member"; membershipId: string; fullName: string | null }
    | { type: "guest"; guestId: string | null; fullName: string | null; expiresAt: string | null; revoked: boolean };
  status: ReviewStatus;
  dueAt: string;
  invitedAt: string;
  respondedAt: string | null;
  submittedAt: string | null;
  declineReason: string | null;
  recommendation: Recommendation | null;
  commentsToAuthor: string | null;
  confidentialComments: string | null;
  scores: Record<string, number>;
  attachment: FileRef | null;
  conflictsAcknowledged: string[] | null;
}

export interface ManagerPaper extends PaperBase {
  view: "manager";
  submittedAt: string | null;
  track: { maxRounds: number; minReviewers: number; reviewerDays: number; fileRules: PaperFileRules };
  author: { membershipId: string; fullName: string | null; memberNo: string | null };
  manager: { membershipId: string; fullName: string | null } | null;
  versions: { round: number; original: FileRef | null; reviewCopy: FileRef | null; extras: PaperExtraRef[]; scrubReport: Record<string, unknown>; responseLetter: string | null; responseFile: FileRef | null; createdAt: string }[];
  reviews: ManagerReview[];
  history: { type: string; round: number; occurredAt: string; audience: string; actorName: string | null; note: string | null; data: Record<string, unknown> }[];
}

export interface ReviewerCandidate {
  membership_id: string;
  full_name: string;
  unit_name: string | null;
  active: number;
  done: number;
  conflicts: string[];
}

// ── news & events (phase 5) ───────────────────────────────────────────────

export type NewsStatus = "draft" | "pending_approval" | "approved" | "scheduled" | "published" | "archived" | "deleted";
export type ChannelPolicy = "direct" | "single" | "multi";
export type ChannelRole = "author" | "approver" | "publisher";

export interface Audience {
  public?: boolean;
  members?: boolean;
  units?: { id: string; tree?: boolean }[];
  roles?: string[];
  memberships?: string[];
}

export interface NewsCard {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  category: string | null;
  tags: string[];
  coverFileId: string | null;
  publishedAt: string | null;
  channelName: string;
  isPublic: boolean;
}

export interface NewsArticle extends Omit<NewsCard, "summary"> {
  summary: string;
  bodyHtml: string;
  source: string | null;
  author: string;
  attachments: { id: string; originalName: string; mimeType: string; sizeBytes: number; scanStatus: string }[];
}

export type EventStatus = "draft" | "published" | "registration_open" | "registration_closed" | "held" | "cancelled";
export type RegistrationStatus = "registered" | "pending" | "approved" | "rejected" | "cancelled" | "waitlisted" | "awaiting_payment";
export type EventVisibility = "own_tenant" | "selected_tenants" | "public";

export interface RegistrationRule {
  members?: boolean;
  authenticated?: boolean;
  /** call for papers only: anyone with an account, members or not */
  anyone?: boolean;
  roles?: string[];
  units?: { id: string; tree?: boolean }[];
  tenants?: string[];
}

export interface EventCard {
  id: string;
  title: string;
  category: string | null;
  organizer: string | null;
  startsAt: string;
  endsAt: string;
  location: string | null;
  online: boolean;
  coverFileId: string | null;
  status: EventStatus;
  capacity: number | null;
  taken: number;
  registrationDeadline: string | null;
  feeAmount: number | null;
  callForPapers: boolean;
  host: { nameFa: string; slug: string } | null;
}

export type ConferenceStage = "awaiting_final" | "awaiting_payment" | "confirmed";
export type Presentation = "oral" | "poster" | "print";

export interface PaperFlow {
  screening: boolean;
  finalVersion: { enabled: boolean; days: number };
  fee: { enabled: boolean; amount: number | null };
  presentation: boolean;
  autoRegister: boolean;
}

/** A conference paper's event and its steps after acceptance (EVT-11). */
export interface ConferenceInfo {
  id: string;
  title: string;
  flow: PaperFlow | null;
  stage: ConferenceStage | null;
  presentation: Presentation | null;
  finalDueAt: string | null;
  finalSubmittedAt: string | null;
  finalFile: { id: string; name: string; sizeBytes: number } | null;
  feeRequestId: string | null;
  registered: boolean;
}

export interface CallForPapers {
  open: boolean;
  deadline: string | null;
  trackName: string;
  reviewMode: ReviewMode | null;
  fileRules: PaperFileRules | null;
  eligible: boolean;
  /** papers stay with the organising university: guests from other universities cannot submit */
  ownMembersOnly: boolean;
  /** anyone with an account may submit (outside authors); signed-out visitors can make one */
  openToAll?: boolean;
  flow: PaperFlow | null;
}

/** Conference page: sections placed in a full-width top, a main column and a side column. */
export type PageArea = "top" | "main" | "side";
export type BuiltinSectionType = "header" | "cover" | "details" | "description" | "registration";
interface PageSectionBase {
  id: string;
  /** first layout (three areas); kept so old pages convert to rows */
  area?: PageArea;
  hidden?: boolean;
  /** small line above the heading */
  eyebrow?: string;
  /** a sentence or two under the heading */
  intro?: string;
  align?: SectionAlign;
  /** card (framed) or plain (straight on the band) */
  variant?: SectionVariant;
}
export type SectionAlign = "start" | "center";
export type SectionVariant = "card" | "plain";
export interface BuiltinPageSection extends PageSectionBase {
  type: BuiltinSectionType;
  /** heading shown instead of the block's own */
  title?: string;
  /** header (hero) only */
  subtitle?: string;
  primaryLabel?: string;
  secondaryLabel?: string;
  countdown?: boolean;
  fileId?: string | null;
}
export interface BannerPageSection extends PageSectionBase {
  type: "banner";
  fileId: string | null;
  subtitle?: string;
  /** short/tall: a cropped strip; auto: the picture at its own proportions (posters, sidebar banners) */
  size?: "short" | "tall" | "auto";
  /** where a click on the banner goes */
  link?: string;
}
/** key dates table: label + calendar day (YYYY-MM-DD) + optional note such as «تمدید شد» */
export interface DatesPageSection extends PageSectionBase {
  type: "dates";
  title?: string;
  rows: { label: string; date: string; note?: string }[];
}
/** speakers / secretaries: photo, name, role, optional link */
export interface PeoplePageSection extends PageSectionBase {
  type: "people";
  title?: string;
  items: { name: string; role?: string; fileId: string | null; link?: string }[];
  /** cards: large portraits; compact: small round photos in a row (committee, secretaries) */
  style?: "cards" | "compact";
}
/** sponsors and indexing services: logo, name (also the logo's alt text), optional link */
export interface SponsorsPageSection extends PageSectionBase {
  type: "sponsors";
  title?: string;
  items: { name: string; fileId: string | null; link?: string }[];
}
/** files to download (paper template, poster…): shown name + uploaded file + optional note */
export interface DownloadsPageSection extends PageSectionBase {
  type: "downloads";
  title?: string;
  items: { name: string; fileId: string; note?: string }[];
}
/** announcements (e.g. «تمدید مهلت ارسال مقاله»): title, day, plain-text body, optional poster */
export interface AnnouncementsPageSection extends PageSectionBase {
  type: "announcements";
  title?: string;
  items: { title: string; date: string; body?: string; fileId: string | null }[];
  /** featured: the first one large, the rest listed; feed: every one as a full post with its poster */
  style?: "featured" | "feed";
}
/** free text with the news editor's formatting (topics, the call…); cleaned on save */
export interface TextPageSection extends PageSectionBase {
  type: "text";
  title?: string;
  html: string;
}
/** big numbers: «۱۲۰ مقاله»، «۴۰ سخنران» */
export interface StatsPageSection extends PageSectionBase {
  type: "stats";
  title?: string;
  items: { value: string; label: string; note?: string }[];
}
/** a call to action: heading, a line and one button */
export interface CtaPageSection extends PageSectionBase {
  type: "cta";
  title: string;
  body?: string;
  buttonLabel?: string;
  /** the registration box, the call for papers, or a web address */
  target: "register" | "call" | "link";
  link?: string;
}
/** a list of links, like a site's side menu (call for papers, author guide, contact…) */
export interface LinksPageSection extends PageSectionBase {
  type: "links";
  title?: string;
  items: { label: string; url: string }[];
}
/** a slider of pictures: each slide is an image with an optional caption and link */
export interface SliderPageSection extends PageSectionBase {
  type: "slider";
  title?: string;
  items: { fileId: string; caption?: string; body?: string; link?: string }[];
  /** cover: every slide cropped to one height; auto: each picture at its own proportions */
  fit?: "cover" | "auto";
  /** height of a cover slider */
  ratio?: "21-9" | "16-9" | "4-3";
  /** seconds between slides; absent or 0 means it only moves when the visitor asks */
  autoplay?: number;
}
export type EventPageSection =
  | SliderPageSection
  | LinksPageSection
  | StatsPageSection
  | CtaPageSection
  | TextPageSection
  | BuiltinPageSection
  | BannerPageSection
  | DatesPageSection
  | PeoplePageSection
  | SponsorsPageSection
  | DownloadsPageSection
  | AnnouncementsPageSection;
/** column split of a row: "2-1" = two-thirds + one-third (RTL: the wide one on the right) */
export type RowLayout = "1" | "1-1" | "2-1" | "1-2" | "1-1-1" | "1-2-1";
export type RowBackground = "none" | "soft" | "brand";
/** a full-width band of the page: its columns hold section ids, top to bottom */
export interface PageRow {
  id: string;
  layout: RowLayout;
  background?: RowBackground;
  /** contained: inside the page width; full: edge to edge */
  width?: "contained" | "full";
  columns: string[][];
}
export interface EventPage {
  sections: EventPageSection[];
  /** always present when read from the API (older pages are converted) */
  rows?: PageRow[];
}

export interface EventDetail extends Omit<EventCard, "online" | "callForPapers"> {
  page: EventPage;
  /** type and size of the page's downloadable files, by file id */
  pageFiles?: Record<string, { mimeType: string; sizeBytes: number }>;
  callForPapers: CallForPapers | null;
  descriptionHtml: string | null;
  onlineUrl: string | null;
  waitlist: boolean;
  requiresApproval: boolean;
  allowCancel: boolean;
  form: FormFieldDef[];
  registration: { open: boolean; eligible: boolean; full: boolean };
  /** the days of a multi-day conference (EVT-10); empty for a one-day event */
  days: EventDay[];
  /** registration groups with their own price; empty = the event's single fee */
  tickets: EventTicket[];
  /** EVT-11: what else can be bought alongside the seat */
  workshops: EventWorkshop[];
  addons: EventAddon[];
  companions: { enabled: boolean; fee: number; max: number };
  forum: { enabled: boolean; writers: "registered" | "members" };
  hasProgram: boolean;
  hasCalls: boolean;
  mine: { id: string; status: RegistrationStatus; code: string; attended: boolean; paymentId: string | null } | null;
  feeAmount: number | null;
}

export interface EventDay {
  id: string;
  day: string;
  title: string | null;
  startsAt: string | null;
  endsAt: string | null;
}

/** A registration group as a visitor sees it (EVT-10). */
export interface EventTicket {
  id: string;
  title: string;
  note: string | null;
  amount: number;
  capacity: number | null;
  remaining: number | null;
  requiresDocs: boolean;
  salesFrom: string | null;
  salesTo: string | null;
  /** on sale right now and not full */
  open: boolean;
  /** the signed-in visitor meets this group's own rule */
  eligible: boolean;
}

/** The same group in the organiser's panel, with its seats sold. */
export interface EventTicketAdmin extends Omit<EventTicket, 'remaining' | 'open' | 'eligible'> {
  eventId: string;
  eligibility: RegistrationRule;
  active: boolean;
  sort: number;
  sold: number;
}

export type DiscountKind = 'percent' | 'amount';

export interface EventDiscount {
  id: string;
  eventId: string;
  code: string;
  kind: DiscountKind;
  value: number;
  maxUses: number | null;
  usedCount: number;
  perUserLimit: number;
  validFrom: string | null;
  validTo: string | null;
  ticketIds: string[];
  active: boolean;
  createdAt: string;
}

export type AddonKind = 'meal' | 'accommodation' | 'transfer' | 'tour' | 'other';

/** A workshop of the conference: its own presenter, room, clock and certificate (EVT-11). */
export interface EventWorkshop {
  id: string;
  dayId: string | null;
  title: string;
  description: string | null;
  presenter: string | null;
  startsAt: string | null;
  endsAt: string | null;
  room: string | null;
  amount: number;
  capacity: number | null;
  remaining: number | null;
  certificate: boolean;
  forCompanions: boolean;
}

/** A meal, a bed or another extra of one day. */
export interface EventAddon {
  id: string;
  dayId: string | null;
  kind: AddonKind;
  title: string;
  note: string | null;
  amount: number;
  capacity: number | null;
  remaining: number | null;
  maxQty: number;
  forCompanions: boolean;
}

export interface EventWorkshopAdmin extends Omit<EventWorkshop, 'remaining'> {
  eventId: string;
  active: boolean;
  sort: number;
  taken: number;
  remaining: number | null;
}

export interface EventAddonAdmin extends Omit<EventAddon, 'remaining'> {
  eventId: string;
  active: boolean;
  sort: number;
  taken: number;
  remaining: number | null;
}

/** One person brought along, as the visitor fills them in. */
export interface CompanionInput {
  fullName: string;
  nationalId?: string;
  relation?: string;
  mobile?: string;
  workshopIds: string[];
  addons: { id: string; qty: number }[];
}

/** Everything the visitor picked, sent to «quote» and then to «registrations». */
export interface EventBasket {
  ticketId: string | null;
  discountCode?: string;
  workshopIds: string[];
  addons: { id: string; qty: number }[];
  companions: CompanionInput[];
}

/** What the portal shows before the person commits: every line, the discount and the total. */
export interface EventQuote {
  subtotal: number;
  discount: number;
  total: number;
  code: string | null;
  /** `who` is the index of the companion the line belongs to, or null for the payer */
  lines: { title: string; qty: number; amount: number; who: number | null }[];
}

// ── the entry badge and the door (EVT-12) ─────────────────────────────────

export type CheckinKind = "entry" | "workshop" | "addon";

/** One badge: the participant themselves, or someone they brought. */
export interface BadgePerson {
  kind: "participant" | "companion";
  id: string;
  registrationId: string;
  companionId: string | null;
  fullName: string;
  /** the person's university, or what the companion is to them */
  subtitle: string | null;
  code: string;
  attendedAt: string | null;
  enteredToday: boolean;
  ticket: string | null;
  workshops: { id: string; title: string; dayId: string | null; startsAt: string | null; endsAt: string | null; room: string | null; qty: number; used: number }[];
  addons: { id: string; title: string; kind: AddonKind; dayId: string | null; qty: number; used: number }[];
}

export interface EventBadge {
  event: { id: string; title: string; startsAt: string; endsAt: string; location: string | null; organizer: string | null; coverFileId: string | null };
  days: { id: string; day: string; title: string | null }[];
  registration: { id: string; status: RegistrationStatus; code: string; total: number; createdAt: string };
  people: BadgePerson[];
}

/** What a scan at the door returns: the whole badge plus the one person scanned. */
export interface ScanResult extends EventBadge {
  person: BadgePerson;
  active: boolean;
}

/** Every badge of an event, for the organiser's print sheet. */
export interface EventBadgeSheet {
  event: EventBadge["event"];
  days: EventBadge["days"];
  people: BadgePerson[];
}

export interface CheckinRow {
  id: string;
  at: string;
  kind: CheckinKind;
  title: string;
  fullName: string;
  companion: boolean;
  code: string;
}

// ── the conference forum (EVT-14) ─────────────────────────────────────────

export interface ForumTopicRow {
  id: string;
  title: string;
  body: string;
  category: string | null;
  author: string;
  official: boolean;
  pinned: boolean;
  locked: boolean;
  hidden: boolean;
  replyCount: number;
  viewCount: number;
  lastReplyAt: string | null;
  createdAt: string;
}

export interface ForumPostRow {
  id: string;
  parentId: string | null;
  body: string;
  author: string;
  official: boolean;
  isAnswer: boolean;
  hidden: boolean;
  likeCount: number;
  liked: boolean;
  isMine: boolean;
  editable: boolean;
  createdAt: string;
  editedAt: string | null;
}

export interface ForumList {
  can: { write: boolean; moderate: boolean };
  categories: { name: string; count: number }[];
  topics: ForumTopicRow[];
}

export interface ForumThread {
  can: { write: boolean; moderate: boolean };
  topic: ForumTopicRow & { isMine: boolean };
  posts: ForumPostRow[];
}

export interface ForumReportRow {
  id: string;
  status: "open" | "kept" | "removed";
  reason: string;
  reporter: string;
  topicId: string | null;
  postId: string | null;
  target: string;
  createdAt: string;
}

export interface ForumSummary {
  enabled: boolean;
  writers: "registered" | "members";
  topics: number;
  posts: number;
  openReports: number;
  unanswered: number;
}

// ── certificates (EVT-13) ─────────────────────────────────────────────────

export type CertificateKind = "participation" | "workshop" | "paper" | "review";

/** The places a value is printed on the artwork; x/y are percentages of the page. */
export interface CertificateField {
  key: "fullName" | "title" | "code" | "eventTitle" | "date" | "organizer" | "note" | "role";
  x: number;
  y: number;
  size: number;
  weight?: "normal" | "bold";
  color?: string;
  align?: "start" | "center" | "end";
  maxWidth?: number | null;
}

export interface CertificateTemplate {
  id: string;
  eventId: string | null;
  kind: CertificateKind;
  title: string;
  backgroundFileId: string | null;
  orientation: "landscape" | "portrait";
  fields: CertificateField[];
  body: string | null;
  active: boolean;
  shared?: boolean;
}

export interface CertificateRow {
  id: string;
  kind: CertificateKind;
  fullName: string;
  title: string;
  code: string;
  issuedAt: string;
  revokedAt: string | null;
  role: string | null;
}

export interface MyCertificate extends Omit<CertificateRow, "role"> {
  kindLabel: string;
  eventId: string | null;
  eventTitle: string | null;
}

/** One certificate laid out: the design, and the values that go in its places. */
export interface CertificateSheet {
  id: string;
  kind: CertificateKind;
  kindLabel: string;
  code: string;
  revokedAt: string | null;
  template: { id: string; title: string; orientation: "landscape" | "portrait"; fields: CertificateField[]; body: string | null; hasBackground: boolean; tenantSlug: string | null } | null;
  values: Record<CertificateField["key"], string>;
}

export type CertificateVerification =
  | { found: false }
  | {
      found: true;
      valid: boolean;
      code: string;
      kind: CertificateKind;
      kindLabel: string;
      fullName: string;
      title: string;
      role: string | null;
      issuedAt: string;
      revokedAt: string | null;
      event: { title: string; startsAt: string; endsAt: string; organizer: string | null } | null;
      university: string | null;
    };

// ── payments & reports (phase 6) ──────────────────────────────────────────

export type PaymentStatus = "created" | "pending" | "succeeded" | "failed" | "cancelled" | "review" | "refunded";

export interface PaymentRow {
  id: string;
  trackingCode: string;
  title: string;
  amount: number;
  status: PaymentStatus;
  refType: "case" | "event_registration" | "manual";
  refId: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface PaymentAttempt {
  id: string;
  adapter: string;
  status: "started" | "succeeded" | "failed" | "unknown" | "cancelled";
  referenceId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string | null;
  authority?: string | null;
  verifyPayload?: Record<string, unknown> | null;
}

export interface PaymentDetail extends PaymentRow {
  serviceKey: string;
  refStepId: string | null;
  payer: { fullName: string; mobile: string | null } | null;
  payable: boolean;
  attempts: PaymentAttempt[];
  receipt: { receiptNo: string; referenceId: string | null; issuedAt: string; amount: number } | null;
  history: { type: string; data: Record<string, unknown>; occurredAt: string; actor: string | null }[];
}

export interface ReportTable {
  title: string;
  columns: { key: string; label: string; type?: "text" | "number" | "date" }[];
  rows: Record<string, unknown>[];
}

// ── the programme of a conference (EVT-15) ────────────────────────────────

export type SessionKind = 'ceremony' | 'talk' | 'panel' | 'poster' | 'workshop' | 'break' | 'other';
export type SessionItemKind = 'paper' | 'talk' | 'break' | 'other';

export interface SessionItemRow {
  id: string;
  sessionId: string;
  paperId: string | null;
  kind: SessionItemKind;
  title: string;
  presenter: string | null;
  affiliation: string | null;
  startsAt: string | null;
  endsAt: string | null;
  note: string | null;
  sort: number;
}

export interface EventSessionRow {
  id: string;
  eventId: string;
  dayId: string | null;
  title: string;
  kind: SessionKind;
  room: string | null;
  chair: string | null;
  description: string | null;
  startsAt: string | null;
  endsAt: string | null;
  onlineUrl: string | null;
  active: boolean;
  sort: number;
  items: SessionItemRow[];
}

export interface EventProgramDay {
  id: string | null;
  day: string | null;
  title: string | null;
  sessions: EventSessionRow[];
}

export interface EventProgram {
  event: { id: string; title: string; startsAt: string | null; endsAt: string | null; location: string | null };
  days: EventProgramDay[];
}

export interface AcceptedPaperOption {
  id: string;
  title: string;
  presentation: string | null;
  author: string | null;
}

// ── the calls of a conference: sponsors, booths, workshops, committee (EVT-16) ──

export type EventCallKind = "sponsor" | "booth" | "workshop" | "committee" | "media" | "other";
export type ApplicationStatus = "submitted" | "needs_fix" | "approved" | "awaiting_payment" | "paid" | "rejected" | "cancelled";

export interface EventCallRow {
  id: string;
  eventId: string;
  kind: EventCallKind;
  title: string;
  description: string | null;
  form: unknown[];
  feeAmount: number | null;
  opensAt: string | null;
  closesAt: string | null;
  capacity: number | null;
  asksOrg: boolean;
  active: boolean;
  sort: number;
  open: boolean;
  count: number;
  approved: number;
}

export interface PublicCall {
  id: string;
  kind: EventCallKind;
  title: string;
  description: string | null;
  form: unknown[];
  feeAmount: number | null;
  closesAt: string | null;
  asksOrg: boolean;
  mine: { id: string; status: ApplicationStatus; code: string; note: string | null; paymentId: string | null; amount: number | null } | null;
}

export interface ApplicationRow {
  id: string;
  callId: string;
  eventId: string;
  code: string;
  orgName: string | null;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  answers: Record<string, unknown>;
  status: ApplicationStatus;
  note: string | null;
  internalNote: string | null;
  amount: number | null;
  paymentRequestId: string | null;
  decidedAt: string | null;
  createdAt: string;
  callTitle: string;
  callKind: EventCallKind;
  applicant: string | null;
  mobile: string | null;
}

export interface MyApplication {
  id: string;
  eventId: string;
  eventTitle: string;
  callTitle: string;
  callKind: EventCallKind;
  code: string;
  status: ApplicationStatus;
  note: string | null;
  amount: number | null;
  paymentId: string | null;
  createdAt: string;
}
