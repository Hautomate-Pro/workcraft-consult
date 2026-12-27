import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  jsonb,
  pgEnum,
  pgTable,
  integer,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const userRole = pgEnum("user_role", ["learner", "instructor", "admin"]);
export const accountState = pgEnum("account_state", [
  "pending",
  "active",
  "suspended",
  "rejected",
]);
export const cohortStatus = pgEnum("cohort_status", [
  "draft",
  "active",
  "completed",
  "archived",
]);
export const paymentProvider = pgEnum("payment_provider", ["paystack", "stripe"]);
export const paymentCurrency = pgEnum("payment_currency", ["NGN", "GBP"]);
export const registrationPaymentStatus = pgEnum("registration_payment_status", [
  "pending",
  "paid",
  "failed",
]);
export const membershipRole = pgEnum("membership_role", [
  "learner",
  "trainer",
  "assessor",
  "supervisor",
]);
export const resourceKind = pgEnum("resource_kind", [
  "document",
  "slides",
  "template",
  "recording",
  "link",
]);
export const learningStorageProvider = pgEnum("learning_storage_provider", [
  "cloudinary",
  "r2",
]);
export const projectSubmissionStatus = pgEnum("project_submission_status", [
  "submitted",
  "revision_requested",
  "approved",
]);
export const groupDeliverableStatus = pgEnum("group_deliverable_status", [
  "submitted",
  "changes_requested",
  "accepted",
]);
export const projectMilestoneStatus = pgEnum("project_milestone_status", [
  "not_started",
  "in_progress",
  "completed",
]);
export const attendanceStatus = pgEnum("attendance_status", [
  "present",
  "absent",
  "excused",
]);

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  fullName: text("full_name").notNull(),
  role: userRole("role").notNull().default("learner"),
  accountState: accountState("account_state").notNull().default("pending"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  approvedBy: uuid("approved_by"),
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  suspendedBy: uuid("suspended_by"),
  stateReason: text("state_reason"),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: createdAt(),
});

// One-time password reset links. Only the SHA-256 hash of the token is stored.
export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const accountInvitations = pgTable(
  "account_invitations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: text("email").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    invitedBy: uuid("invited_by").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    cohortId: uuid("cohort_id"),
    paymentProvider: paymentProvider("payment_provider"),
    currency: paymentCurrency("currency"),
    amountMinor: integer("amount_minor"),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("account_invitation_email_pending_idx")
      .on(t.email)
      .where(sql`${t.acceptedAt} is null and ${t.revokedAt} is null`),
  ]
);

export const courses = pgTable("courses", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: text("title").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  status: text("status").notNull().default("draft"),
  createdAt: createdAt(),
});

export const cohorts = pgTable("cohorts", {
  id: uuid("id").defaultRandom().primaryKey(),
  courseId: uuid("course_id").notNull(),
  name: text("name").notNull(),
  startDate: timestamp("start_date", { withTimezone: true }).notNull(),
  endDate: timestamp("end_date", { withTimezone: true }).notNull(),
  timezone: text("timezone").notNull().default("Africa/Lagos"),
  paymentProvider: paymentProvider("payment_provider"),
  currency: paymentCurrency("currency"),
  tuitionAmountMinor: integer("tuition_amount_minor"),
  status: cohortStatus("status").notNull().default("draft"),
  createdAt: createdAt(),
});

export const registrationPayments = pgTable(
  "registration_payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    invitationId: uuid("invitation_id").notNull(),
    provider: paymentProvider("provider").notNull(),
    providerReference: text("provider_reference"),
    checkoutUrl: text("checkout_url"),
    amountMinor: integer("amount_minor").notNull(),
    currency: paymentCurrency("currency").notNull(),
    status: registrationPaymentStatus("status").notNull().default("pending"),
    fullName: text("full_name").notNull(),
    passwordHash: text("password_hash"),
    userId: uuid("user_id"),
    createdAt: createdAt(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("registration_payment_provider_reference_idx")
      .on(t.providerReference)
      .where(sql`${t.providerReference} is not null`),
    uniqueIndex("registration_payment_pending_invitation_idx")
      .on(t.invitationId)
      .where(sql`${t.status} = 'pending'`),
  ]
);

export const classGroups = pgTable("class_groups", {
  id: uuid("id").defaultRandom().primaryKey(),
  cohortId: uuid("cohort_id").notNull(),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

export const projectGroups = pgTable("project_groups", {
  id: uuid("id").defaultRandom().primaryKey(),
  cohortId: uuid("cohort_id").notNull(),
  name: text("name").notNull(),
  brief: text("brief"),
  createdAt: createdAt(),
});

export const projectSubmissions = pgTable(
  "project_submissions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectGroupId: uuid("project_group_id").notNull(),
    learnerId: uuid("learner_id").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    url: text("url").notNull(),
    status: projectSubmissionStatus("status").notNull().default("submitted"),
    reviewerFeedback: text("reviewer_feedback"),
    reviewedBy: uuid("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("project_submission_group_learner_idx").on(t.projectGroupId, t.learnerId),
  ]
);

export const projectGroupMessages = pgTable("project_group_messages", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectGroupId: uuid("project_group_id").notNull(),
  authorId: uuid("author_id").notNull(),
  body: text("body").notNull(),
  mentionedUserIds: jsonb("mentioned_user_ids").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  createdAt: createdAt(),
});

// One portfolio per learner: profile, visibility and the shareable address.
export const portfolios = pgTable("portfolios", {
  id: uuid("id").defaultRandom().primaryKey(),
  learnerId: uuid("learner_id").notNull().unique(),
  slug: text("slug").notNull().unique(),
  // private: only the learner. unlisted: anyone with the link including the key. public: anyone with the link.
  visibility: text("visibility").notNull().default("private"),
  shareKey: text("share_key").notNull(),
  headline: text("headline"),
  summary: text("summary"),
  skills: text("skills").array().notNull().default(sql`'{}'::text[]`),
  tools: text("tools").array().notNull().default(sql`'{}'::text[]`),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Evidence: either approved individual work (submission_id) or an accepted group deliverable (deliverable_id).
export const portfolioEntries = pgTable(
  "portfolio_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    submissionId: uuid("submission_id").unique(),
    deliverableId: uuid("deliverable_id"),
    learnerId: uuid("learner_id").notNull(),
    reflection: text("reflection").notNull(),
    evidenceUrl: text("evidence_url"),
    isPublic: boolean("is_public").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("portfolio_entries_learner_deliverable").on(t.learnerId, t.deliverableId),
    check(
      "portfolio_entries_one_source",
      sql`(${t.submissionId} IS NOT NULL) <> (${t.deliverableId} IS NOT NULL)`
    ),
  ]
);

export const projectMilestones = pgTable("project_milestones", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectGroupId: uuid("project_group_id").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  dueAt: timestamp("due_at", { withTimezone: true }),
  // Optional rubric used to score this milestone's group deliverables.
  rubricId: uuid("rubric_id"),
  createdBy: uuid("created_by").notNull(),
  createdAt: createdAt(),
});

export const groupDeliverables = pgTable(
  "group_deliverables",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectGroupId: uuid("project_group_id").notNull(),
    milestoneId: uuid("milestone_id").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    url: text("url").notNull(),
    submittedBy: uuid("submitted_by").notNull(),
    status: groupDeliverableStatus("status").notNull().default("submitted"),
    reviewerFeedback: text("reviewer_feedback"),
    reviewedBy: uuid("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("group_deliverable_group_milestone_idx").on(t.projectGroupId, t.milestoneId),
  ]
);

export const groupDeliverableVersions = pgTable(
  "group_deliverable_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    deliverableId: uuid("deliverable_id").notNull(),
    version: integer("version").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    url: text("url").notNull(),
    submittedBy: uuid("submitted_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("group_deliverable_version_idx").on(t.deliverableId, t.version),
  ]
);

export const projectMilestoneProgress = pgTable(
  "project_milestone_progress",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    milestoneId: uuid("milestone_id").notNull(),
    learnerId: uuid("learner_id").notNull(),
    status: projectMilestoneStatus("status").notNull().default("not_started"),
    note: text("note"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("project_milestone_progress_learner_idx").on(t.milestoneId, t.learnerId),
  ]
);

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").notNull(),
    cohortId: uuid("cohort_id"),
    classGroupId: uuid("class_group_id"),
    projectGroupId: uuid("project_group_id"),
    role: membershipRole("role").notNull(),
    startAt: timestamp("start_at", { withTimezone: true }).notNull().defaultNow(),
    endAt: timestamp("end_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("membership_user_class_active_idx")
      .on(t.userId, t.cohortId, t.classGroupId, t.role)
      .where(sql`${t.endAt} is null and ${t.classGroupId} is not null`),
    uniqueIndex("membership_user_project_active_idx")
      .on(t.userId, t.cohortId, t.projectGroupId, t.role)
      .where(sql`${t.endAt} is null and ${t.projectGroupId} is not null`),
  ]
);

export const auditEvents = pgTable("audit_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  actorId: uuid("actor_id").notNull(),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id"),
  reason: text("reason"),
  metadata: jsonb("metadata"),
  createdAt: createdAt(),
});

export const learningResources = pgTable(
  "learning_resources",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    resourceKey: uuid("resource_key").notNull(),
    version: integer("version").notNull(),
    cohortId: uuid("cohort_id").notNull(),
    classGroupId: uuid("class_group_id"),
    module: text("module").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    kind: resourceKind("kind").notNull(),
    url: text("url"),
    storageKey: text("storage_key"),
    storageProvider: learningStorageProvider("storage_provider"),
    storageResourceType: text("storage_resource_type"),
    fileName: text("file_name"),
    contentType: text("content_type"),
    sizeBytes: integer("size_bytes"),
    uploadSessionId: uuid("upload_session_id"),
    required: boolean("required").notNull().default(false),
    // Lesson position inside the cohort. All versions of one resource share the same value.
    sortOrder: integer("sort_order").notNull().default(0),
    releaseAt: timestamp("release_at", { withTimezone: true }).notNull().defaultNow(),
    published: boolean("published").notNull().default(false),
    changeNote: text("change_note"),
    authorId: uuid("author_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("learning_resource_version_idx").on(t.resourceKey, t.version),
    uniqueIndex("learning_resource_upload_session_idx")
      .on(t.uploadSessionId)
      .where(sql`${t.uploadSessionId} is not null`),
  ]
);

export const learningResourceUploads = pgTable("learning_resource_uploads", {
  id: uuid("id").defaultRandom().primaryKey(),
  objectKey: text("object_key").notNull().unique(),
  uploadedBy: uuid("uploaded_by").notNull(),
  storageProvider: learningStorageProvider("storage_provider"),
  storageResourceType: text("storage_resource_type"),
  cohortId: uuid("cohort_id").notNull(),
  classGroupId: uuid("class_group_id"),
  fileName: text("file_name").notNull(),
  contentType: text("content_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

export const learningResourceProgress = pgTable(
  "learning_resource_progress",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    resourceId: uuid("resource_id").notNull(),
    learnerId: uuid("learner_id").notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("learning_resource_progress_learner_resource_idx").on(
      t.learnerId,
      t.resourceId
    ),
  ]
);

export const learningAnnouncements = pgTable("learning_announcements", {
  id: uuid("id").defaultRandom().primaryKey(),
  cohortId: uuid("cohort_id").notNull(),
  classGroupId: uuid("class_group_id"),
  title: text("title").notNull(),
  body: text("body").notNull(),
  mentionedUserIds: jsonb("mentioned_user_ids").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
  authorId: uuid("author_id").notNull(),
  createdAt: createdAt(),
});

export const classSessions = pgTable("class_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  cohortId: uuid("cohort_id").notNull(),
  classGroupId: uuid("class_group_id").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  meetingUrl: text("meeting_url"),
  location: text("location"),
  createdBy: uuid("created_by").notNull(),
  createdAt: createdAt(),
});

export const classSessionAttendance = pgTable(
  "class_session_attendance",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: uuid("session_id").notNull(),
    learnerId: uuid("learner_id").notNull(),
    status: attendanceStatus("status").notNull(),
    markedBy: uuid("marked_by").notNull(),
    markedAt: timestamp("marked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("class_session_attendance_learner_idx").on(
      t.sessionId,
      t.learnerId
    ),
  ]
);

export const interestRegistrations = pgTable(
  "interest_registrations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    location: text("location"),
    currentRole: text("current_role"),
    programme: text("programme").notNull().default("pmp-bootcamp"),
    note: text("note"),
    consent: boolean("consent").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("interest_email_programme_idx").on(t.email, t.programme),
  ]
);

export const messageStatus = pgEnum("message_status", ["new", "read", "replied"]);

export const contactMessages = pgTable("contact_messages", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  subject: text("subject"),
  message: text("message").notNull(),
  status: messageStatus("status").notNull().default("new"),
  createdAt: createdAt(),
});

export type User = typeof users.$inferSelect;
export type InterestRegistration = typeof interestRegistrations.$inferSelect;
export type NewInterestRegistration = typeof interestRegistrations.$inferInsert;
export type ContactMessage = typeof contactMessages.$inferSelect;
export type NewContactMessage = typeof contactMessages.$inferInsert;
// Rubrics belong to a course (programme) and are reused by its cohorts.
export const rubrics = pgTable("rubrics", {
  id: uuid("id").defaultRandom().primaryKey(),
  courseId: uuid("course_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  createdBy: uuid("created_by").notNull(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const rubricCriteria = pgTable("rubric_criteria", {
  id: uuid("id").defaultRandom().primaryKey(),
  rubricId: uuid("rubric_id").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  maxPoints: integer("max_points").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

// One current assessment per group deliverable; saving again replaces it (the change is audited).
export const assessments = pgTable("assessments", {
  id: uuid("id").defaultRandom().primaryKey(),
  deliverableId: uuid("deliverable_id").notNull().unique(),
  rubricId: uuid("rubric_id").notNull(),
  reviewerId: uuid("reviewer_id").notNull(),
  deliverableVersion: integer("deliverable_version").notNull(),
  totalPoints: integer("total_points").notNull(),
  maxPoints: integer("max_points").notNull(),
  groupFeedback: text("group_feedback"),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const assessmentScores = pgTable(
  "assessment_scores",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    assessmentId: uuid("assessment_id").notNull(),
    criterionId: uuid("criterion_id").notNull(),
    points: integer("points").notNull(),
    comment: text("comment"),
  },
  (t) => [uniqueIndex("assessment_scores_unique").on(t.assessmentId, t.criterionId)]
);

// Private feedback for one learner. Only that learner and staff can read it.
export const assessmentLearnerFeedback = pgTable(
  "assessment_learner_feedback",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    assessmentId: uuid("assessment_id").notNull(),
    learnerId: uuid("learner_id").notNull(),
    message: text("message").notNull(),
  },
  (t) => [uniqueIndex("assessment_learner_feedback_unique").on(t.assessmentId, t.learnerId)]
);

// In-app notifications. (user, type, ref_key) is unique so the same event never notifies twice.
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").notNull(),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    link: text("link"),
    refKey: text("ref_key").notNull().default(""),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("notifications_dedupe").on(t.userId, t.type, t.refKey),
    index("notifications_user_idx").on(t.userId, t.createdAt),
  ]
);

// Throttle for scheduled work that runs lazily (one row per job).
export const jobRuns = pgTable("job_runs", {
  name: text("name").primaryKey(),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }).notNull().defaultNow(),
});
