export interface ArtifactSummary {
  readonly directory: string;
  readonly files: readonly string[];
}

export interface PlatformLogger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface PlatformUtilities {
  readonly logger: PlatformLogger;
  resolveWithin(root: string, relativePath: string): string;
  inspectArtifact(directory: string): Promise<ArtifactSummary>;
}

export interface ResolvedCapability {
  readonly id: string;
  readonly package: string;
  readonly version: string;
  readonly entry: string;
  readonly provides: readonly string[];
  readonly config: Readonly<Record<string, unknown>>;
}

export interface ApplicationContext {
  readonly application: Readonly<{ id: string; name: string; version: string }>;
  readonly source: Readonly<{ commit: string | null }>;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly paths: Readonly<{ root: string; manifest: string; artifact: string }>;
  readonly capabilities: Readonly<Record<string, ResolvedCapability>>;
  readonly platform: PlatformUtilities;
  readonly results: Readonly<Record<string, unknown>>;
}

export type LifecycleHook<T = unknown> = (context: ApplicationContext) => T | Promise<T>;

export interface ApplicationLifecycle {
  validate?: LifecycleHook;
  prepare?: LifecycleHook;
  build: LifecycleHook;
  packageArtifact?: LifecycleHook<ArtifactSummary>;
  verify?: LifecycleHook;
}

export interface DeploymentProvider {
  deploy(input: {
    applicationDirectory: string;
    artifactDirectory: string;
    deploymentConfig: Record<string, unknown>;
    environment: Readonly<Record<string, string | undefined>>;
    application: Readonly<{ id: string; name: string; version: string }>;
  }): Promise<{
    provider: string;
    application: string;
    config: unknown;
    sourceCommit: string | null;
    url: string | null;
  }>;
}

export declare const APPLICATION_CONTRACT_VERSION: 1;
export declare const lifecycleStages: readonly ["validate", "prepare", "build", "packageArtifact", "verify"];
export declare function validateApplicationManifest(manifest: unknown): Record<string, unknown>;
export declare function readApplicationManifest(applicationDirectory: string): Promise<Record<string, unknown>>;
export declare function resolveApplicationCapabilities(applicationDirectory: string, contract: Record<string, unknown>): Promise<Readonly<Record<string, ResolvedCapability>>>;
export declare function runApplicationLifecycle(input: {
  applicationDirectory: string;
  mode?: "build" | "deploy";
  environment?: Readonly<Record<string, string | undefined>>;
  provider?: DeploymentProvider;
}): Promise<{
  application: Readonly<{ id: string; name: string; version: string }>;
  source: Readonly<{ commit: string | null }>;
  artifact: ArtifactSummary;
  capabilities: Readonly<Record<string, ResolvedCapability>>;
  results: Readonly<Record<string, unknown>>;
}>;

export declare const logger: PlatformLogger;
export declare function resolveWithin(root: string, relativePath: string): string;
export declare function inspectArtifact(directory: string, options?: { applicationRoot?: string }): Promise<ArtifactSummary>;
