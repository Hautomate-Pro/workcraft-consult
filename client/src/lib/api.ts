export type InterestPayload = {
  fullName: string;
  email: string;
  phone?: string;
  location?: string;
  currentRole?: string;
  note?: string;
  consent: boolean;
  programme: "pmp-bootcamp";
};

export type ContactPayload = {
  name: string;
  email: string;
  subject?: string;
  message: string;
};

export type LoginPayload = {
  email: string;
  password: string;
};

export type Role = "learner" | "instructor" | "admin";
export type AccountState = "pending" | "active" | "suspended" | "rejected";
export type SessionUser = {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  accountState: AccountState;
};

export type InterestRow = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  location: string | null;
  currentRole: string | null;
  programme: string;
  note: string | null;
  consent: boolean;
  createdAt: string;
};

export type MessageStatus = "new" | "read" | "replied";

export type MessageRow = {
  id: string;
  name: string;
  email: string;
  subject: string | null;
  message: string;
  status: MessageStatus;
  createdAt: string;
};

export type AdminUserRow = {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  accountState: AccountState;
  stateReason: string | null;
  approvedAt: string | null;
  suspendedAt: string | null;
  createdAt: string;
};

export type LearningWorkspace = {
  courses: Array<{
    cohortId: string | null;
    classGroupId: string | null;
    projectGroupId: string | null;
    classGroupName: string | null;
    projectGroupName: string | null;
    cohortName: string;
    courseTitle: string;
    membershipRole: "learner" | "trainer" | "assessor" | "supervisor";
    startDate: string;
    endDate: string;
    cohortStatus: "draft" | "active" | "completed" | "archived";
  }>;
  resources: Array<{
    id: string;
    resourceKey: string;
    version: number;
    cohortId: string;
    classGroupId: string | null;
    module: string;
    title: string;
    description: string | null;
    kind: "document" | "slides" | "template" | "recording" | "link";
    url: string | null;
    fileName: string | null;
    sizeBytes: number | null;
    required: boolean;
    sortOrder: number;
    releaseAt: string;
    published: boolean;
    changeNote: string | null;
    createdAt: string;
  }>;
  resourceProgress: Array<{
    resourceId: string;
    learnerId: string;
    learnerName: string;
    completedAt: string | null;
  }>;
  classSessions: Array<{
    id: string;
    cohortId: string;
    classGroupId: string;
    cohortName: string;
    courseTitle: string;
    classGroupName: string;
    title: string;
    description: string | null;
    startsAt: string;
    endsAt: string;
    meetingUrl: string | null;
    location: string | null;
  }>;
  sessionAttendance: Array<{
    sessionId: string;
    learnerId: string;
    learnerName: string;
    status: "present" | "absent" | "excused";
    markedAt: string;
  }>;
  announcements: Array<{
    id: string;
    cohortId: string;
    classGroupId: string | null;
    title: string;
    body: string;
    publishedAt: string;
    createdAt: string;
    mentioned: boolean;
  }>;
  groupLearners: Array<{
    userId: string;
    fullName: string;
    email: string;
    cohortId: string | null;
    classGroupId: string | null;
  }>;
  projectGroups: ProjectGroup[];
  projectSubmissions: ProjectSubmission[];
  groupDeliverables: GroupDeliverable[];
  groupDeliverableVersions: GroupDeliverableVersion[];
  projectMilestones: ProjectMilestone[];
  milestoneProgress: MilestoneProgress[];
  portfolioEntries: PortfolioEntry[];
};

export type ProjectGroup = {
  id: string;
  cohortId: string;
  cohortName: string;
  name: string;
  brief: string | null;
};

export type ProjectSubmissionStatus = "submitted" | "revision_requested" | "approved";

export type ProjectSubmission = {
  id: string;
  projectGroupId: string;
  projectGroupName: string;
  learnerId: string;
  learnerName: string;
  title: string;
  summary: string;
  url: string;
  status: ProjectSubmissionStatus;
  reviewerFeedback: string | null;
  reviewedAt: string | null;
  submittedAt: string;
};

export type GroupDeliverableStatus = "submitted" | "changes_requested" | "accepted";

export type GroupDeliverable = {
  id: string;
  projectGroupId: string;
  projectGroupName: string;
  milestoneId: string;
  milestoneTitle: string;
  title: string;
  summary: string;
  url: string;
  submittedBy: string;
  submitterName: string;
  status: GroupDeliverableStatus;
  reviewerFeedback: string | null;
  reviewedAt: string | null;
  version: number;
  submittedAt: string;
};

export type GroupDeliverableVersion = {
  id: string;
  deliverableId: string;
  version: number;
  title: string;
  summary: string;
  url: string;
  submittedBy: string;
  submitterName: string;
  createdAt: string;
};

export type ProjectGroupMessage = {
  id: string;
  projectGroupId: string;
  authorId: string;
  authorName: string;
  body: string;
  mentionedUserIds: string[];
  createdAt: string;
};

export type ProjectGroupMember = {
  userId: string;
  fullName: string;
};

export type ProjectMilestone = {
  id: string;
  projectGroupId: string;
  title: string;
  description: string | null;
  dueAt: string | null;
  createdAt: string;
};

export type MilestoneProgress = {
  id: string;
  milestoneId: string;
  learnerId: string;
  learnerName: string;
  status: "not_started" | "in_progress" | "completed";
  note: string | null;
  completedAt: string | null;
  updatedAt: string;
};

export type PortfolioEntry = {
  id: string;
  submissionId: string;
  reflection: string;
  evidenceUrl: string | null;
  isPublic: boolean;
  updatedAt: string;
};

export type PortfolioEvidence = {
  kind: "individual" | "group";
  title: string;
  summary: string;
  projectUrl: string;
  reflection: string;
  evidenceUrl: string | null;
  approvedAt: string | null;
  groupName: string | null;
};

export type PublicPortfolio = {
  slug: string;
  learnerName: string;
  headline: string | null;
  summary: string | null;
  skills: string[];
  tools: string[];
  entries: PortfolioEvidence[];
};

export type CohortStatus = "draft" | "active" | "completed" | "archived";

export type LearningSetup = {
  courses: Array<{
    id: string;
    title: string;
    slug: string;
    description: string | null;
    status: string;
    createdAt: string;
  }>;
  cohorts: Array<{
    id: string;
    courseId: string;
    courseTitle: string;
    name: string;
    startDate: string;
    endDate: string;
    timezone: string;
    paymentProvider: "paystack" | "stripe" | null;
    currency: "NGN" | "GBP" | null;
    tuitionAmountMinor: number | null;
    status: CohortStatus;
  }>;
  classGroups: Array<{ id: string; cohortId: string; name: string; createdAt: string }>;
  projectGroups: Array<{
    id: string;
    cohortId: string;
    name: string;
    brief: string | null;
    createdAt: string;
  }>;
  memberships: Array<{
    id: string;
    userId: string;
    fullName: string;
    email: string;
    cohortId: string | null;
    cohortName: string | null;
    classGroupId: string | null;
    projectGroupId: string | null;
    membershipRole: "learner" | "trainer" | "assessor" | "supervisor";
    startAt: string;
    endAt: string | null;
  }>;
};

type SuccessResponse = { ok: true };

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((item) => typeof item === "string");
}

async function request(path: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(path, {
      credentials: "same-origin",
      ...init,
      headers: { "Content-Type": "application/json", ...init.headers },
    });
  } catch {
    throw new ApiError(0, "Unable to reach the server. Please try again later.");
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new ApiError(response.status, "The server returned an unreadable response. Please try again.");
  }

  if (!response.ok) {
    const message =
      isRecord(result) && typeof result.error === "string"
        ? result.error
        : "Your request could not be completed. Please try again.";
    throw new ApiError(response.status, message);
  }
  if (!isRecord(result)) {
    throw new ApiError(response.status, "The server returned an unexpected response. Please try again.");
  }
  if (typeof result.error === "string") throw new ApiError(response.status, result.error);
  return result;
}

function parseUser(value: unknown): SessionUser {
  if (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.email === "string" &&
    typeof value.fullName === "string" &&
    (value.role === "learner" || value.role === "instructor" || value.role === "admin") &&
    (value.accountState === "pending" ||
      value.accountState === "active" ||
      value.accountState === "suspended" ||
      value.accountState === "rejected")
  ) {
    return {
      id: value.id,
      email: value.email,
      fullName: value.fullName,
      role: value.role,
      accountState: value.accountState,
    };
  }
  throw new ApiError(500, "The server returned an unexpected response. Please try again.");
}

function postJson(path: string, payload?: unknown) {
  return request(path, {
    method: "POST",
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
}

async function expectOk(result: Promise<Record<string, unknown>>): Promise<SuccessResponse> {
  const data = await result;
  if (data.ok === true) return { ok: true };
  throw new ApiError(500, "The server returned an unexpected response. Please try again.");
}

export const submitInterest = (payload: InterestPayload) => expectOk(postJson("/api/interest", payload));
export const submitContact = (payload: ContactPayload) => expectOk(postJson("/api/contact", payload));

export type AccountInvitationRow = {
  id: string;
  email: string;
  createdAt: string;
  expiresAt: string;
  cohortId: string | null;
  cohortName: string | null;
  paymentProvider: "paystack" | "stripe" | null;
  currency: "NGN" | "GBP" | null;
  amountMinor: number | null;
  pendingPayment: boolean;
  acceptedAt: string | null;
  revokedAt: string | null;
};

export async function fetchAccountInvitations(): Promise<AccountInvitationRow[]> {
  const result = await request("/api/admin/invitations");
  return Array.isArray(result.items) ? (result.items as AccountInvitationRow[]) : [];
}

export async function createAccountInvitation(email: string, cohortId: string): Promise<{
  invitation: Pick<AccountInvitationRow, "id" | "email" | "expiresAt">;
  token: string;
  deliveryStatus: "sent" | "not_configured" | "failed";
  deliveryMessage: string;
}> {
  const result = await postJson("/api/admin/invitations", { email, cohortId });
  if (
    isRecord(result.invitation) &&
    typeof result.invitation.id === "string" &&
    typeof result.invitation.email === "string" &&
    typeof result.invitation.expiresAt === "string" &&
    typeof result.token === "string" &&
    (result.deliveryStatus === "sent" ||
      result.deliveryStatus === "not_configured" ||
      result.deliveryStatus === "failed") &&
    typeof result.deliveryMessage === "string"
  ) {
    return {
      invitation: {
        id: result.invitation.id,
        email: result.invitation.email,
        expiresAt: result.invitation.expiresAt,
      },
      token: result.token,
      deliveryStatus: result.deliveryStatus,
      deliveryMessage: result.deliveryMessage,
    };
  }
  throw new ApiError(500, "The server returned an unexpected response. Please try again.");
}

export async function fetchAccountInvitation(token: string): Promise<{
  email: string;
  expiresAt: string;
  cohortId: string;
  cohortName: string;
  courseTitle: string;
  paymentProvider: "paystack" | "stripe";
  currency: "NGN" | "GBP";
  amountMinor: number;
}> {
  const result = await request(`/api/auth/invitations/${encodeURIComponent(token)}`);
  if (
    isRecord(result.invitation) &&
    typeof result.invitation.email === "string" &&
    typeof result.invitation.expiresAt === "string" &&
    typeof result.invitation.cohortId === "string" &&
    typeof result.invitation.cohortName === "string" &&
    typeof result.invitation.courseTitle === "string" &&
    (result.invitation.paymentProvider === "paystack" || result.invitation.paymentProvider === "stripe") &&
    (result.invitation.currency === "NGN" || result.invitation.currency === "GBP") &&
    typeof result.invitation.amountMinor === "number"
  ) {
    return {
      email: result.invitation.email,
      expiresAt: result.invitation.expiresAt,
      cohortId: result.invitation.cohortId,
      cohortName: result.invitation.cohortName,
      courseTitle: result.invitation.courseTitle,
      paymentProvider: result.invitation.paymentProvider,
      currency: result.invitation.currency,
      amountMinor: result.invitation.amountMinor,
    };
  }
  throw new ApiError(500, "The server returned an unexpected response. Please try again.");
}

export const revokeAccountInvitation = (id: string, reason: string) =>
  expectOk(
    request(`/api/admin/invitations/${id}/revoke`, {
      method: "PATCH",
      body: JSON.stringify({ reason }),
    })
  );

export async function signIn(payload: LoginPayload): Promise<SessionUser> {
  const result = await postJson("/api/auth/login", payload);
  if (result.ok !== true) {
    throw new ApiError(500, "The server returned an unexpected response. Please try again.");
  }
  return parseUser(result.user);
}

export async function fetchMe(): Promise<SessionUser | null> {
  try {
    const result = await request("/api/auth/me");
    return parseUser(result.user);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export const signOut = () => expectOk(postJson("/api/auth/logout"));

export type RegistrationPaymentStatus = "pending" | "paid" | "failed";

export async function startRegistrationPayment(payload: {
  fullName: string;
  email: string;
  password: string;
  invitationToken: string;
}): Promise<{ paymentId: string; checkoutUrl: string }> {
  const result = await postJson("/api/payments/registration-checkout", payload);
  if (
    typeof result.paymentId === "string" &&
    typeof result.checkoutUrl === "string" &&
    /^https:\/\//i.test(result.checkoutUrl)
  ) {
    return { paymentId: result.paymentId, checkoutUrl: result.checkoutUrl };
  }
  throw new ApiError(500, "The server returned an unexpected checkout response.");
}

export async function verifyRegistrationPayment(
  paymentId: string,
  payload: { providerReference?: string; checkoutSessionId?: string } = {}
): Promise<{
  status: RegistrationPaymentStatus;
  amountMinor: number;
  currency: "NGN" | "GBP";
}> {
  const result = await request(`/api/payments/registrations/${paymentId}/verify`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (
    (result.status === "pending" || result.status === "paid" || result.status === "failed") &&
    typeof result.amountMinor === "number" &&
    (result.currency === "NGN" || result.currency === "GBP")
  ) {
    return {
      status: result.status,
      amountMinor: result.amountMinor,
      currency: result.currency,
    };
  }
  throw new ApiError(500, "The server returned an unexpected payment status.");
}

export type RegistrationPaymentRow = {
  id: string;
  email: string;
  fullName: string;
  cohortName: string | null;
  courseTitle: string | null;
  provider: "paystack" | "stripe";
  currency: "NGN" | "GBP";
  amountMinor: number;
  status: RegistrationPaymentStatus;
  createdAt: string;
  paidAt: string | null;
};

export async function fetchRegistrationPayments(): Promise<RegistrationPaymentRow[]> {
  const result = await request("/api/admin/payments");
  if (!Array.isArray(result.items)) {
    throw new ApiError(500, "The server returned an unexpected payment list.");
  }
  return result.items as RegistrationPaymentRow[];
}

export async function fetchInterest(): Promise<InterestRow[]> {
  const result = await request("/api/admin/interest");
  return Array.isArray(result.items) ? (result.items as InterestRow[]) : [];
}

export async function fetchMessages(): Promise<MessageRow[]> {
  const result = await request("/api/admin/messages");
  return Array.isArray(result.items) ? (result.items as MessageRow[]) : [];
}

export const updateMessageStatus = (id: string, status: MessageStatus) =>
  expectOk(request(`/api/admin/messages/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }));

export async function fetchUsers(): Promise<AdminUserRow[]> {
  const result = await request("/api/admin/users");
  return Array.isArray(result.items) ? (result.items as AdminUserRow[]) : [];
}

export type AccountStateNotificationStatus =
  | "sent"
  | "not_configured"
  | "failed"
  | "not_applicable";

export async function updateUserState(
  id: string,
  accountState: AccountState,
  reason: string
): Promise<{ notificationStatus: AccountStateNotificationStatus; notificationMessage: string }> {
  const result = await request(`/api/admin/users/${id}/state`, {
    method: "PATCH",
    body: JSON.stringify({ accountState, reason }),
  });
  if (
    result.ok === true &&
    (result.notificationStatus === "sent" ||
      result.notificationStatus === "not_configured" ||
      result.notificationStatus === "failed" ||
      result.notificationStatus === "not_applicable") &&
    typeof result.notificationMessage === "string"
  ) {
    return {
      notificationStatus: result.notificationStatus,
      notificationMessage: result.notificationMessage,
    };
  }
  throw new ApiError(500, "The server returned an unexpected response. Please try again.");
}

export const updateUserRole = (id: string, role: Role, reason: string) =>
  expectOk(
    request(`/api/admin/users/${id}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role, reason }),
    })
  );

export async function fetchLearningWorkspace(): Promise<LearningWorkspace> {
  const result = await request("/api/learning/workspace");
  if (
    !isRecord(result.workspace) ||
    !Array.isArray(result.workspace.courses) ||
    !Array.isArray(result.workspace.resources) ||
    !Array.isArray(result.workspace.resourceProgress) ||
    !Array.isArray(result.workspace.classSessions) ||
    !Array.isArray(result.workspace.sessionAttendance) ||
    !Array.isArray(result.workspace.announcements) ||
    !Array.isArray(result.workspace.groupLearners) ||
    !Array.isArray(result.workspace.projectGroups) ||
    !Array.isArray(result.workspace.projectSubmissions) ||
    !Array.isArray(result.workspace.groupDeliverables) ||
    !Array.isArray(result.workspace.groupDeliverableVersions) ||
    !Array.isArray(result.workspace.projectMilestones) ||
    !Array.isArray(result.workspace.milestoneProgress) ||
    !Array.isArray(result.workspace.portfolioEntries)
  ) {
    throw new ApiError(500, "The server returned an unexpected response. Please try again.");
  }
  return result.workspace as LearningWorkspace;
}

function isProjectGroupMessage(value: unknown): value is ProjectGroupMessage {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.projectGroupId === "string" &&
    typeof value.authorId === "string" &&
    typeof value.authorName === "string" &&
    typeof value.body === "string" &&
    Array.isArray(value.mentionedUserIds) &&
    value.mentionedUserIds.every((id) => typeof id === "string") &&
    typeof value.createdAt === "string"
  );
}

function isProjectGroupMember(value: unknown): value is ProjectGroupMember {
  return (
    isRecord(value) &&
    typeof value.userId === "string" &&
    typeof value.fullName === "string"
  );
}

export async function fetchProjectGroupMessages(
  projectGroupId: string
): Promise<{ messages: ProjectGroupMessage[]; members: ProjectGroupMember[] }> {
  const result = await request(`/api/learning/project-groups/${projectGroupId}/messages`);
  if (
    !Array.isArray(result.messages) ||
    !result.messages.every(isProjectGroupMessage) ||
    !Array.isArray(result.members) ||
    !result.members.every(isProjectGroupMember)
  ) {
    throw new ApiError(500, "The server returned an unexpected response. Please try again.");
  }
  return { messages: result.messages, members: result.members };
}

export async function sendProjectGroupMessage(
  projectGroupId: string,
  body: string,
  mentionedUserIds: string[]
): Promise<{ message: ProjectGroupMessage; notificationMessage: string }> {
  const result = await request(`/api/learning/project-groups/${projectGroupId}/messages`, {
    method: "POST",
    body: JSON.stringify({ body, mentionedUserIds }),
  });
  if (
    !isProjectGroupMessage(result.message) ||
    typeof result.notificationMessage !== "string"
  ) {
    throw new ApiError(500, "The server returned an unexpected response. Please try again.");
  }
  return { message: result.message, notificationMessage: result.notificationMessage };
}

export async function fetchLearningSetup(): Promise<LearningSetup> {
  const result = await request("/api/admin/learning-setup");
  if (
    !Array.isArray(result.courses) ||
    !Array.isArray(result.cohorts) ||
    !Array.isArray(result.classGroups) ||
    !Array.isArray(result.projectGroups) ||
    !Array.isArray(result.memberships)
  ) {
    throw new ApiError(500, "The server returned an unexpected response. Please try again.");
  }
  return result as LearningSetup;
}

export const createCourse = (payload: {
  title: string;
  slug: string;
  description?: string;
}) => request("/api/admin/courses", { method: "POST", body: JSON.stringify(payload) });

export const createCohort = (payload: {
  courseId: string;
  name: string;
  startDate: string;
  endDate: string;
  timezone: string;
  paymentProvider: "paystack" | "stripe";
  tuitionAmount: number;
}) => request("/api/admin/cohorts", { method: "POST", body: JSON.stringify(payload) });

export const updateCohortPricing = (
  cohortId: string,
  payload: { paymentProvider: "paystack" | "stripe"; tuitionAmount: number; reason: string }
) =>
  request(`/api/admin/cohorts/${cohortId}/pricing`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });

export const updateCohortStatus = (
  cohortId: string,
  status: Exclude<CohortStatus, "draft">,
  reason: string
) =>
  request(`/api/admin/cohorts/${cohortId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status, reason }),
  });

export const createClassGroup = (cohortId: string, name: string) =>
  request(`/api/admin/cohorts/${cohortId}/class-groups`, {
    method: "POST",
    body: JSON.stringify({ name }),
  });

export const createProjectGroup = (cohortId: string, name: string, brief?: string) =>
  request(`/api/admin/cohorts/${cohortId}/project-groups`, {
    method: "POST",
    body: JSON.stringify({ name, brief }),
  });

export const createMembership = (payload: {
  userId: string;
  cohortId: string;
  classGroupId?: string;
  projectGroupId?: string;
  role: "learner" | "trainer" | "assessor" | "supervisor";
  reason: string;
}) => request("/api/admin/memberships", { method: "POST", body: JSON.stringify(payload) });

export const revokeMembership = (id: string, reason: string) =>
  request(`/api/admin/memberships/${id}`, {
    method: "DELETE",
    body: JSON.stringify({ reason }),
  });

export type LearningResourceKind = "document" | "slides" | "template" | "recording" | "link";

export async function createLearningResourceUpload(payload: {
  cohortId: string;
  classGroupId: string | null;
  fileName: string;
  sizeBytes: number;
}): Promise<{ uploadId: string; uploadUrl: string; uploadFields: Record<string, string> }> {
  const result = await request("/api/learning/resources/uploads", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (
    typeof result.uploadId !== "string" ||
    typeof result.uploadUrl !== "string" ||
    !isStringRecord(result.uploadFields)
  ) {
    throw new ApiError(500, "The server returned an unexpected upload response.");
  }
  return {
    uploadId: result.uploadId,
    uploadUrl: result.uploadUrl,
    uploadFields: result.uploadFields,
  };
}

export function uploadLearningResourceFile(
  uploadUrl: string,
  file: File,
  uploadFields: Record<string, string>,
  onProgress: (percentage: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", uploadUrl);
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });
    request.addEventListener("load", () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new ApiError(request.status, "The file upload failed. Please try again."));
      }
    });
    request.addEventListener("error", () => {
      reject(new ApiError(0, "Unable to reach Cloudinary. Please try the upload again."));
    });
    const formData = new FormData();
    formData.append("file", file);
    for (const [key, value] of Object.entries(uploadFields)) {
      formData.append(key, value);
    }
    request.send(formData);
  });
}

export const createLearningResource = (payload: {
  cohortId: string;
  classGroupId: string;
  module: string;
  title: string;
  description?: string;
  kind: LearningResourceKind;
  url?: string;
  uploadId?: string;
  required: boolean;
  releaseAt?: string;
  published: boolean;
}) => request("/api/learning/resources", { method: "POST", body: JSON.stringify(payload) });

export type LearningAnnouncementNotificationStatus =
  | "sent"
  | "not_configured"
  | "failed"
  | "no_recipients";

export async function createLearningAnnouncement(payload: {
  cohortId: string;
  classGroupId?: string;
  mentionedUserIds?: string[];
  title: string;
  body: string;
}): Promise<{
  notificationStatus: LearningAnnouncementNotificationStatus;
  notificationMessage: string;
  recipientCount: number;
  mentionedCount: number;
}> {
  const result = await request("/api/learning/announcements", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (
    (result.notificationStatus === "sent" ||
      result.notificationStatus === "not_configured" ||
      result.notificationStatus === "failed" ||
      result.notificationStatus === "no_recipients") &&
    typeof result.notificationMessage === "string" &&
    typeof result.recipientCount === "number" &&
    Number.isInteger(result.recipientCount) &&
    result.recipientCount >= 0 &&
    typeof result.mentionedCount === "number" &&
    Number.isInteger(result.mentionedCount) &&
    result.mentionedCount >= 0
  ) {
    return {
      notificationStatus: result.notificationStatus,
      notificationMessage: result.notificationMessage,
      recipientCount: result.recipientCount,
      mentionedCount: result.mentionedCount,
    };
  }
  throw new ApiError(500, "The server returned an unexpected response. Please try again.");
}

export const submitProjectWork = (payload: {
  projectGroupId: string;
  title: string;
  summary: string;
  url: string;
}) =>
  request("/api/learning/project-submissions", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const reviewProjectWork = (
  id: string,
  payload: { status: "revision_requested" | "approved"; feedback?: string }
) =>
  request(`/api/learning/project-submissions/${id}/review`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });

export const submitGroupDeliverable = (payload: {
  projectGroupId: string;
  milestoneId: string;
  title: string;
  summary: string;
  url: string;
}) =>
  request("/api/learning/group-deliverables", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const reviewGroupDeliverable = (
  id: string,
  payload: { status: "changes_requested" | "accepted"; feedback?: string }
) =>
  request(`/api/learning/group-deliverables/${id}/review`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });

export const createProjectMilestone = (payload: {
  rubricId?: string;
  projectGroupId: string;
  title: string;
  description?: string;
  dueAt?: string;
}) =>
  request("/api/learning/project-milestones", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const updateMilestoneProgress = (
  id: string,
  payload: { status: "not_started" | "in_progress" | "completed"; note?: string }
) =>
  request(`/api/learning/project-milestones/${id}/progress`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });

export const updateLearningResourceProgress = (
  id: string,
  payload: { completed: boolean }
) =>
  request(`/api/learning/resources/${id}/progress`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });

export const createClassSession = (payload: {
  cohortId: string;
  classGroupId: string;
  title: string;
  description?: string;
  startsAt: string;
  endsAt: string;
  meetingUrl?: string;
  location?: string;
}) =>
  request("/api/learning/class-sessions", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const updateClassSessionAttendance = (
  sessionId: string,
  learnerId: string,
  status: "present" | "absent" | "excused" | null
) =>
  request(`/api/learning/class-sessions/${sessionId}/attendance/${learnerId}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });

export const savePortfolioEntry = (
  submissionId: string,
  payload: { reflection: string; evidenceUrl?: string; isPublic: boolean }
) =>
  request(`/api/learning/portfolio/${submissionId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });

export async function fetchPublicPortfolio(ref: string, key?: string): Promise<PublicPortfolio> {
  const query = key ? `?key=${encodeURIComponent(key)}` : "";
  const result = await request(`/api/portfolio/public/${encodeURIComponent(ref)}${query}`);
  if (!isRecord(result.portfolio) || typeof result.portfolio.learnerName !== "string" || !Array.isArray(result.portfolio.entries)) {
    throw new Error("This portfolio is not available.");
  }
  return result.portfolio as unknown as PublicPortfolio;
}

export const createLearningResourceVersion = (
  id: string,
  payload: { url?: string; uploadId?: string; changeNote?: string }
) =>
  request(`/api/learning/resources/${id}/versions`, {
    method: "POST",
    body: JSON.stringify(payload),
  });


export const requestPasswordReset = (email: string) =>
  expectOk(postJson("/api/auth/forgot-password", { email }));
export const resetPassword = (token: string, password: string) =>
  expectOk(postJson("/api/auth/reset-password", { token, password }));

export const reorderLearningResources = (payload: { classGroupId: string; resourceKeys: string[] }) =>
  request("/api/learning/resources/order", { method: "PUT", body: JSON.stringify(payload) });

export type RubricCriterion = {
  id: string;
  rubricId: string;
  title: string;
  description: string | null;
  maxPoints: number;
  sortOrder: number;
};

export type Rubric = {
  id: string;
  courseId: string;
  courseTitle?: string;
  name: string;
  description: string | null;
  archivedAt: string | null;
  createdAt: string;
  criteria: RubricCriterion[];
};

export type DeliverableAssessment = {
  rubric: Rubric | null;
  assessment: null | {
    id: string;
    totalPoints: number;
    maxPoints: number;
    groupFeedback: string | null;
    scores: Array<{ criterionId: string; points: number; comment: string | null }>;
    learnerFeedback: Array<{ learnerId: string; message: string }>;
  };
  learners: Array<{ userId: string; fullName: string }>;
};

export type GradebookEntry = {
  assessmentId: string;
  deliverableId: string;
  projectGroupId: string;
  projectGroupName: string;
  cohortName: string;
  courseTitle: string;
  milestoneTitle: string;
  deliverableTitle: string;
  status: GroupDeliverableStatus;
  version: number;
  totalPoints: number;
  maxPoints: number;
  groupFeedback: string | null;
  rubricName: string;
  updatedAt: string;
  criteria: Array<{
    criterionId: string;
    title: string;
    description: string | null;
    maxPoints: number;
    points: number;
    comment: string | null;
  }>;
  learnerFeedback: Array<{ learnerId: string; learnerName: string; message: string }>;
};

export async function fetchRubrics(params: { projectGroupId?: string; includeArchived?: boolean }): Promise<Rubric[]> {
  const query = new URLSearchParams();
  if (params.projectGroupId) query.set("projectGroupId", params.projectGroupId);
  if (params.includeArchived) query.set("includeArchived", "1");
  const result = await request(`/api/assessments/rubrics?${query.toString()}`);
  return Array.isArray(result.rubrics) ? (result.rubrics as Rubric[]) : [];
}

export const createRubric = (payload: {
  courseId: string;
  name: string;
  description?: string;
  criteria: Array<{ title: string; maxPoints: number }>;
}) => request("/api/assessments/rubrics", { method: "POST", body: JSON.stringify(payload) });

export const setRubricArchived = (id: string, archived: boolean) =>
  request(`/api/assessments/rubrics/${id}/archive`, { method: "PATCH", body: JSON.stringify({ archived }) });

export async function fetchDeliverableAssessment(id: string): Promise<DeliverableAssessment> {
  return (await request(`/api/assessments/deliverables/${id}`)) as unknown as DeliverableAssessment;
}

export const saveDeliverableAssessment = (
  id: string,
  payload: {
    status: "changes_requested" | "accepted";
    scores: Array<{ criterionId: string; points: number; comment?: string }>;
    groupFeedback?: string;
    learnerFeedback: Array<{ learnerId: string; message: string }>;
  }
) => request(`/api/assessments/deliverables/${id}`, { method: "PUT", body: JSON.stringify(payload) });

export async function fetchGradebook(): Promise<GradebookEntry[]> {
  const result = await request("/api/assessments/gradebook");
  return Array.isArray(result.entries) ? (result.entries as GradebookEntry[]) : [];
}

export type AppNotification = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
};

export async function fetchNotifications(): Promise<{ notifications: AppNotification[]; unreadCount: number }> {
  const result = await request("/api/notifications");
  return {
    notifications: Array.isArray(result.notifications) ? (result.notifications as AppNotification[]) : [],
    unreadCount: typeof result.unreadCount === "number" ? result.unreadCount : 0,
  };
}
export const markNotificationRead = (id: string) => request(`/api/notifications/${id}/read`, { method: "POST" });
export const markAllNotificationsRead = () => request("/api/notifications/read-all", { method: "POST" });

export type AuditEvent = {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  reason: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  actorName: string | null;
  actorEmail: string | null;
};

export async function fetchAuditEvents(params: {
  before?: string;
  entityType?: string;
  action?: string;
  limit?: number;
}): Promise<AuditEvent[]> {
  const query = new URLSearchParams();
  if (params.before) query.set("before", params.before);
  if (params.entityType) query.set("entityType", params.entityType);
  if (params.action) query.set("action", params.action);
  if (params.limit) query.set("limit", String(params.limit));
  const result = await request(`/api/admin/audit?${query.toString()}`);
  return Array.isArray(result.events) ? (result.events as AuditEvent[]) : [];
}

export const updateCourse = (id: string, payload: { title: string; description?: string }) =>
  request(`/api/admin/courses/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
export const updateCohortDetails = (
  id: string,
  payload: { name: string; startDate: string; endDate: string; timezone: string }
) => request(`/api/admin/cohorts/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
export const updateClassGroup = (id: string, name: string) =>
  request(`/api/admin/class-groups/${id}`, { method: "PATCH", body: JSON.stringify({ name }) });
export const updateProjectGroup = (id: string, payload: { name: string; brief?: string }) =>
  request(`/api/admin/project-groups/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
export const deleteClassGroup = (id: string) => request(`/api/admin/class-groups/${id}`, { method: "DELETE" });
export const deleteProjectGroup = (id: string) => request(`/api/admin/project-groups/${id}`, { method: "DELETE" });
export const moveMembership = (id: string, payload: { projectGroupId: string; reason: string }) =>
  request(`/api/admin/memberships/${id}/move`, { method: "POST", body: JSON.stringify(payload) });

export type BulkInvitationRow = {
  email: string;
  status: "invited" | "skipped" | "invalid" | "failed";
  message: string;
  deliveryStatus?: "sent" | "not_configured" | "failed";
  token?: string;
};

export async function bulkInviteLearners(cohortId: string, emails: string[]): Promise<BulkInvitationRow[]> {
  const result = await postJson("/api/admin/invitations/bulk", { cohortId, emails });
  return Array.isArray(result.results) ? (result.results as BulkInvitationRow[]) : [];
}

export type PortfolioVisibility = "private" | "unlisted" | "public";

export type OwnPortfolio = {
  slug: string;
  visibility: PortfolioVisibility;
  shareKey: string;
  headline: string | null;
  summary: string | null;
  skills: string[];
  tools: string[];
};

export type PortfolioWorkItem = {
  kind: "individual" | "group";
  id: string;
  title: string;
  summary: string;
  url: string;
  approvedAt: string | null;
  groupName: string | null;
  entry: { reflection: string; evidenceUrl: string | null; isPublic: boolean } | null;
};

export async function fetchMyPortfolio(): Promise<{ portfolio: OwnPortfolio; work: PortfolioWorkItem[] }> {
  const result = await request("/api/portfolio/mine");
  return { portfolio: result.portfolio as unknown as OwnPortfolio, work: (result.work ?? []) as PortfolioWorkItem[] };
}
export async function saveMyPortfolioProfile(payload: { headline: string; summary: string; skills: string[]; tools: string[] }) {
  return (await request("/api/portfolio/mine/profile", { method: "PATCH", body: JSON.stringify(payload) })).portfolio as unknown as OwnPortfolio;
}
export async function saveMyPortfolioVisibility(payload: { visibility: PortfolioVisibility; slug?: string }) {
  return (await request("/api/portfolio/mine/visibility", { method: "PATCH", body: JSON.stringify(payload) })).portfolio as unknown as OwnPortfolio;
}
export async function regeneratePortfolioKey() {
  return (await request("/api/portfolio/mine/share-key", { method: "POST" })).portfolio as unknown as OwnPortfolio;
}
export const saveMyPortfolioEntry = (
  kind: "individual" | "group",
  id: string,
  payload: { reflection: string; evidenceUrl?: string; isPublic: boolean }
) => request(`/api/portfolio/mine/entries/${kind}/${id}`, { method: "PUT", body: JSON.stringify(payload) });
