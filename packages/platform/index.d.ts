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

export interface ApplicationContext {
  readonly application: Readonly<{ name: string; version: string }>;
  readonly source: Readonly<{ commit: string | null }>;
  /** Build/runtime configuration only. GitHub context and deployment credentials are excluded. */
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly paths: Readonly<{ root: string; manifest: string; artifact: string }>;
  readonly platform: PlatformUtilities;
  readonly results: Readonly<Record<string, unknown>>;
}

/** Hook results must be structured-cloneable; hooks run with a sanitized worker-thread environment. */
export type LifecycleHook<T = unknown> = (context: ApplicationContext) => T | Promise<T>;

export interface ApplicationLifecycle {
  validate?: LifecycleHook;
  prepare?: LifecycleHook;
  build: LifecycleHook;
  packageArtifact?: LifecycleHook<ArtifactSummary>;
  deployPrepare?: LifecycleHook<Record<string, unknown>>;
  verify?: LifecycleHook;
}

export interface DeploymentProvider {
  deploy(input: {
    applicationDirectory: string;
    deploymentConfig: Record<string, unknown>;
    environment: Readonly<Record<string, string | undefined>>;
    application: Readonly<{ name: string; version: string }>;
  }): Promise<{
    provider: string;
    application: string;
    config: string;
    sourceCommit: string | null;
    url: string | null;
  }>;
}

export declare const lifecycleStages: readonly [
  "validate",
  "prepare",
  "build",
  "packageArtifact",
  "deployPrepare",
  "verify"
];

export declare function runApplicationLifecycle(input: {
  applicationDirectory: string;
  mode?: "build" | "deploy";
  environment?: Readonly<Record<string, string | undefined>>;
  provider?: DeploymentProvider;
}): Promise<{
  application: Readonly<{ name: string; version: string }>;
  source: Readonly<{ commit: string | null }>;
  artifact: ArtifactSummary;
  results: Readonly<Record<string, unknown>>;
}>;

export declare const logger: PlatformLogger;
export declare function resolveWithin(root: string, relativePath: string): string;
export declare function inspectArtifact(directory: string): Promise<ArtifactSummary>;
export declare function createCloudflareProvider(input: { platformDirectory: string }): DeploymentProvider;
