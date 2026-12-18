export interface TurnstileVerifyInput {
  token: string;
  action: string;
  hostname: string;
}
export type TurnstileVerifyResult =
  | Readonly<{ status: "verified" }>
  | Readonly<{
      status: "rejected";
      reason: "invalid-token" | "invalid-action" | "invalid-hostname" | "expired" | "action-mismatch" | "hostname-mismatch";
    }>
  | Readonly<{ status: "unavailable" }>;
export interface TurnstileSiteverifyResult {
  success: boolean;
  action: string | null;
  hostname: string | null;
  expired: boolean;
}
export interface TurnstileHostServices {
  "turnstile.siteverify": (input: { token: string }) => Promise<TurnstileSiteverifyResult>;
}
export interface TurnstileCapability {
  id: "turnstile";
  version: "1.0.0";
  services: {
    "turnstile.verify": (input: TurnstileVerifyInput) => Promise<TurnstileVerifyResult>;
  };
}
export declare function createCapability(input: {
  services: TurnstileHostServices;
}): Promise<TurnstileCapability>;
