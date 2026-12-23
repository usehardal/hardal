import type { HardalFailure, HardalResult, PackageErrorCode } from "./types";

export const PACKAGE_PATH = "hardal";

export function nowIso(): string {
  return new Date().toISOString();
}

export function packageError(
  code: PackageErrorCode,
  message: string,
  details?: unknown,
): HardalFailure {
  const error: HardalFailure["error"] = { code, message };
  if (details !== undefined) {
    error.details = details;
  }
  return {
    success: false,
    error,
    timestamp: nowIso(),
    path: PACKAGE_PATH,
  };
}

export function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

export function notInBrowser(): HardalFailure {
  return packageError(
    "NOT_IN_BROWSER",
    "Hardal runs in the browser; this call was made without window or document",
  );
}

export function asResult(value: unknown): HardalResult {
  if (
    value &&
    typeof value === "object" &&
    "success" in value &&
    typeof (value as HardalResult).success === "boolean"
  ) {
    return value as HardalResult;
  }
  return {
    success: true,
    data: {},
    timestamp: nowIso(),
    path: PACKAGE_PATH,
  };
}
