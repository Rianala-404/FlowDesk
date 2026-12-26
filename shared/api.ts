import type { FormAnswers, FormSchema, WorkflowDefinition } from "./schemas";

export type RequestStatus = "draft" | "pending" | "in_progress" | "approved" | "refused";
export type TaskStatus = "pending" | "approved" | "refused" | "cancelled";
export type VersionStatus = "draft" | "published" | "retired";
export type MemberStatus = "active" | "disabled";

export interface RoleDTO {
  id: string;
  name: string;
  description: string;
  archived: boolean;
  memberCount: number;
}

export interface MemberDTO {
  id: string;
  userId: string;
  name: string;
  email: string;
  isAdmin: boolean;
  roleIds: string[];
  managerId: string | null;
  managerName: string | null;
  status: MemberStatus;
  isSelf: boolean;
  isPersona: boolean;
  createdAt: string;
}

export interface InvitationDTO {
  id: string;
  email: string;
  name: string;
  roleIds: string[];
  isAdmin: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface TeamResponse {
  members: MemberDTO[];
  roles: RoleDTO[];
  invitations: InvitationDTO[];
  canManage: boolean;
  isDemo: boolean;
}

export interface SandboxPersona {
  membershipId: string;
  name: string;
  isAdmin: boolean;
  roleNames: string[];
}

export interface MeResponse {
  user: { id: string; email: string; name: string };
  membership: {
    id: string;
    organizationId: string;
    organizationName: string;
    isAdmin: boolean;
    roleIds: string[];
    roleNames: string[];
    managerId: string | null;
    isDemo: boolean;
    sandbox: boolean;
  };
  personas: SandboxPersona[];
}

export interface AuthSessionResponse extends MeResponse {
  token: string;
}

export interface InvitationPublicDTO {
  organizationName: string;
  email: string;
  name: string;
  expired: boolean;
  accepted: boolean;
  revoked: boolean;
}

export interface VersionSummaryDTO {
  id: string;
  versionNumber: number;
  status: VersionStatus;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  publishedByName: string | null;
  requestCount: number;
}

export interface VersionDetailDTO extends VersionSummaryDTO {
  formSchema: FormSchema;
  workflow: WorkflowDefinition;
}

export interface ProcessListItemDTO {
  id: string;
  name: string;
  description: string;
  prefix: string;
  archivedAt: string | null;
  publishedVersionNumber: number | null;
  publishedAt: string | null;
  hasDraft: boolean;
  draftVersionNumber: number | null;
  requestCount: number;
  updatedAt: string;
}

export interface ProcessDetailDTO {
  process: {
    id: string;
    name: string;
    description: string;
    prefix: string;
    archivedAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
  published: VersionDetailDTO | null;
  draft: VersionDetailDTO | null;
  versions: VersionSummaryDTO[];
  canEdit: boolean;
  canCreateDraft: boolean;
}

export interface PendingTaskSummaryDTO {
  id: string;
  nodeId: string;
  nodeLabel: string;
  assigneeLabel: string;
  mine: boolean;
}

export interface RequestListItemDTO {
  id: string;
  reference: string | null;
  title: string;
  status: RequestStatus;
  processId: string;
  processName: string;
  processPrefix: string;
  requesterMembershipId: string;
  requesterName: string;
  createdAt: string;
  submittedAt: string | null;
  decidedAt: string | null;
  updatedAt: string;
  pendingTasks: PendingTaskSummaryDTO[];
  myPendingTaskId: string | null;
  isMine: boolean;
}

export interface RequestListResponse {
  requests: RequestListItemDTO[];
  summary: {
    toTreat: number;
    mineOpen: number;
  };
}

export interface AttachmentDTO {
  id: string;
  fieldId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface TaskDTO {
  id: string;
  nodeId: string;
  nodeLabel: string;
  assignmentType: "member" | "role" | "requester_manager" | "fallback_admin";
  assigneeLabel: string;
  status: TaskStatus;
  fallback: boolean;
  resolvedByMembershipId: string | null;
  resolvedByName: string | null;
  resolvedAt: string | null;
  comment: string | null;
  createdAt: string;
  canAct: boolean;
}

export interface RequestEventDTO {
  id: string;
  type: string;
  nodeId: string | null;
  label: string | null;
  comment: string | null;
  actorMembershipId: string | null;
  actorName: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface RequestDetailDTO {
  request: {
    id: string;
    reference: string | null;
    title: string;
    status: RequestStatus;
    data: FormAnswers;
    submittedAt: string | null;
    decidedAt: string | null;
    createdAt: string;
    updatedAt: string;
    process: { id: string; name: string; prefix: string };
    version: { id: string; versionNumber: number; publishedAt: string | null };
    requester: { membershipId: string; name: string };
  };
  formSchema: FormSchema;
  workflow: WorkflowDefinition;
  tasks: TaskDTO[];
  events: RequestEventDTO[];
  attachments: AttachmentDTO[];
  myPendingTaskId: string | null;
  permissions: {
    canEditDraft: boolean;
    canSubmit: boolean;
    canDecide: boolean;
    canComment: boolean;
    canManageAttachments: boolean;
  };
}

export interface NewRequestFormDTO {
  process: { id: string; name: string; description: string; prefix: string };
  versionId: string;
  versionNumber: number;
  formSchema: FormSchema;
}

export interface TaskQueueItemDTO {
  taskId: string;
  requestId: string;
  reference: string | null;
  title: string;
  processName: string;
  requesterName: string;
  nodeLabel: string;
  assigneeLabel: string;
  createdAt: string;
  submittedAt: string | null;
  fallback: boolean;
}

export interface DashboardStatsDTO {
  submitted: number;
  pending: number;
  inProgress: number;
  approved: number;
  refused: number;
  decided: number;
  approvalRate: number | null;
  avgProcessingHours: number | null;
}

export interface ProcessStatDTO {
  processId: string;
  name: string;
  prefix: string;
  submitted: number;
  pending: number;
  inProgress: number;
  approved: number;
  refused: number;
}

export interface ActivityItemDTO {
  id: string;
  requestId: string;
  reference: string | null;
  title: string;
  type: string;
  label: string | null;
  comment: string | null;
  actorName: string | null;
  createdAt: string;
}

export interface DecisionItemDTO {
  eventId: string;
  requestId: string;
  reference: string | null;
  title: string;
  decision: "approved" | "refused";
  nodeLabel: string | null;
  comment: string | null;
  createdAt: string;
}

export interface DashboardResponse {
  isAdmin: boolean;
  stats: DashboardStatsDTO | null;
  byProcess: ProcessStatDTO[];
  recentActivity: ActivityItemDTO[];
  myTasks: TaskQueueItemDTO[];
  myRecentDecisions: DecisionItemDTO[];
  myRequests: {
    open: RequestListItemDTO[];
    recent: RequestListItemDTO[];
    counts: Record<RequestStatus, number>;
  };
  processesToStart: { id: string; name: string; description: string; prefix: string }[];
}

export interface NotificationDTO {
  id: string;
  type: string;
  requestId: string | null;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsResponse {
  notifications: NotificationDTO[];
  unreadCount: number;
}
