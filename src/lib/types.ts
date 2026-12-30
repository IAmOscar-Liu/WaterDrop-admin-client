export interface Account {
  id: string;
  name: string | null;
  email: string;
  role: "admin" | "seller" | "employee";
  status: "active" | "inactive" | "banned";
}
export interface ConsentVersion {
  id: string;
  policyKey: string;
  version: string;
  title: string;
  locale: string;
  documentUrl: string | null;
  documentSha256: string;
  byteSize: number;
  createdAt: string;
  publishedAt: string | null;
}
export interface ConsentPolicy {
  policyRevision: number;
  enforcementEnabled: boolean;
  currentVersion: ConsentVersion | null;
}
export interface VersionPage {
  versions: ConsentVersion[];
  counts?: Record<string, number>;
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
export type VersionFilter = "all" | "draft" | "published";
