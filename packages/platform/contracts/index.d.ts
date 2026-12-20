export type OperationProfile = "preview" | "production";
export type OperationKind = "build" | "test" | "test:live" | "deploy" | "deployment:status" | "deployment:rollback" | "migrate:plan" | "migrate:apply";
export interface RuntimeBindings { variables?: readonly string[]; secrets?: readonly string[]; }
export interface DeploymentProfile { configFile: string; runtimeBindings?: RuntimeBindings; }
export interface RuntimeProviderDeclaration { provider: string; config?: Readonly<Record<string, unknown>>; }
export interface ApplicationContractV2 {
  contractVersion: 2;
  id: string;
  artifact: { directory: string; entry: string };
  build: { command: string; args?: readonly string[]; environment?: readonly string[] };
  tests: { local: readonly { name: string; command: string; args?: readonly string[] }[]; live: Readonly<Record<OperationProfile, string>> };
  deployment: { provider: string; profiles: Readonly<Record<OperationProfile, DeploymentProfile>>; sourceDirectories?: readonly string[] };
  migrations?: { provider: string; schema: string; directory: string };
  runtime?: { providers?: Readonly<Record<string, RuntimeProviderDeclaration>> };
  capabilities?: Readonly<Record<string, unknown>>;
}
export interface ApplicationManifestV2 { name: string; version: string; creatorWorkspace: ApplicationContractV2; }
export interface ResolvedApplicationManifest {
  root: string;
  manifestPath: string;
  manifest: ApplicationManifestV2;
  contract: ApplicationContractV2;
  artifactDirectory: string;
  artifactEntry: string;
  application: Readonly<{ id: string; name: string; version: string }>;
}
export interface ProviderManifestV2 {
  name: string;
  creatorWorkspaceProvider: { contractVersion: 2; id: string; runtime?: { contractVersion: 1; exports: readonly string[]; provides: readonly string[] } };
}
export interface OperationRequest { operation: OperationKind; applicationDirectory: string; profile?: OperationProfile; artifactDirectory?: string; mode?: "plan" | "apply"; sourceCommit?: string | null; environment?: Readonly<Record<string, string | undefined>>; }
export interface OperationContext {
  operation: OperationKind;
  application: Readonly<{ id: string; name?: string; version?: string }>;
  profile?: OperationProfile | null;
  sourceCommit?: string | null;
  applicationRoot?: string | null;
  provider?: string | null;
  providerConfig?: Readonly<Record<string, unknown>>;
  environment?: Readonly<Record<string, string | undefined>>;
}
export interface ArtifactDescriptor {
  directory: string;
  entry: string;
  files: readonly string[];
  checksum?: string | null;
  metadata?: Readonly<Record<string, unknown>>;
}
export interface OperationDiagnostic {
  code: string;
  message: string;
  severity?: "info" | "warning" | "error";
  retryable?: boolean;
}
export interface OperationResult<T = Record<string, unknown>> {
  operationId: string;
  operation: OperationKind;
  applicationId: string;
  profile: OperationProfile | null;
  sourceCommit: string | null;
  status: "success" | "failure" | "partial";
  startedAt: string;
  completedAt: string;
  data: T;
  diagnostics: readonly OperationDiagnostic[];
}
export interface DeploymentProvider {
  deploy(context: OperationContext & { artifact: ArtifactDescriptor; applicationDirectory: string; deploymentConfig: DeploymentProfile }): Promise<Record<string, unknown>>;
  status?(context: OperationContext): Promise<Record<string, unknown>>;
  rollback?(context: OperationContext): Promise<Record<string, unknown>>;
}
export interface MigrationRecord { name: string; checksum: string; sql: string; }
export interface MigrationSession {
  readApplied(): Promise<Array<{ name: string; checksum: string }>>;
  applyMigration(migration: MigrationRecord): Promise<void>;
}
export interface MigrationProvider {
  withLock<T>(context: { connectionString: string; schema: string; mode: "plan" | "apply" }, operation: (session: MigrationSession) => Promise<T>): Promise<T>;
}
export class PlatformError extends Error {
  code: string;
  category: string;
  retryable: boolean;
  constructor(message: string, options?: { code?: string; category?: string; retryable?: boolean; cause?: unknown });
}
export const APPLICATION_CONTRACT_VERSION: 2;
export const PLATFORM_CONTRACT_VERSION: 2;
export const OPERATION_KINDS: readonly OperationKind[];
export const OPERATION_PROFILES: readonly OperationProfile[];
export function validateApplicationManifest(manifest: unknown): ApplicationContractV2;
export function readApplicationManifest(applicationDirectory: string): Promise<ResolvedApplicationManifest>;
export function resolveWithin(root: string, relativePath: string, label?: string): string;
export function resolveProfile(contract: ApplicationContractV2, profile: OperationProfile): Readonly<{ name: OperationProfile; config: Readonly<DeploymentProfile> }>;
export function validateProviderManifest(manifest: unknown, expectedName: string): ProviderManifestV2["creatorWorkspaceProvider"];
export function validateOperationRequest(value: unknown): OperationRequest;
export function createOperationRequest(input: OperationRequest): Readonly<OperationRequest>;
export function validateOperationContext(value: unknown): OperationContext;
export function createOperationContext(input: OperationContext): Readonly<OperationContext>;
export function validateArtifactDescriptor(value: unknown): ArtifactDescriptor;
export function createArtifactDescriptor(input: ArtifactDescriptor): Readonly<ArtifactDescriptor>;
export function validateOperationResult(value: unknown): OperationResult;
export function validateDeploymentProvider(provider: unknown): DeploymentProvider;
export function validateMigrationProvider(provider: unknown): MigrationProvider;
export function appendOperationEvent(file: string, event: { operationId: string; status: string; [key: string]: unknown }): Promise<void>;
export function createOperationResult<T = Record<string, unknown>>(input: { operationId?: string; operation: OperationKind; application: { id: string }; profile?: OperationProfile | null; sourceCommit?: string | null; status: "success" | "failure" | "partial"; startedAt: string; data?: T; diagnostics?: OperationDiagnostic[] }): Readonly<OperationResult<T>>;
