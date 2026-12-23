export type ConsentValue = "granted" | "denied";

export type ConsentStatusValue = ConsentValue | "unknown";

export type TrackerErrorCode =
  | "INVALID_EVENT_NAME"
  | "CONSENT_REQUIRED"
  | "NETWORK_ERROR"
  | "TRACKER_ERROR"
  | "HTTP_ERROR";

export type PackageErrorCode =
  | "NOT_IN_BROWSER"
  | "SCRIPT_LOAD_FAILED"
  | "TRACKER_NOT_STARTED"
  | "TRACKER_TIMEOUT"
  | "INIT_INVALID";

export type HardalErrorCode = TrackerErrorCode | PackageErrorCode;

export type HardalSuccess<T = Record<string, unknown>> = {
  success: true;
  data: T;
  timestamp: string;
  path: string;
};

export type HardalFailure = {
  success: false;
  error: {
    code: HardalErrorCode | string;
    message: string;
    details?: unknown;
  };
  timestamp: string;
  path: string;
};

export type HardalResult<T = Record<string, unknown>> =
  | HardalSuccess<T>
  | HardalFailure;

export type InitOptions = {
  host: string;
  tenantId: string;
  sourceId: string;
  autoTrack?: boolean;
  spa?: boolean;
  consent?: ConsentValue;
  nonce?: string;
};

export type TrackData = Record<string, unknown>;

export type IdentifyInput = string | number | TrackData;

export type HardalTracker = {
  track: (eventName: string, data?: TrackData) => Promise<HardalResult>;
  pageview: (
    targetUrl?: string,
    extraData?: TrackData,
  ) => Promise<HardalResult>;
  identify: (
    idOrData: IdentifyInput,
    data?: TrackData,
  ) => Promise<HardalResult>;
  consent: (value: ConsentValue) => Promise<HardalResult>;
  consentStatus: () => HardalResult<{ consent: ConsentStatusValue }>;
};

declare global {
  interface Window {
    hrd?: Partial<HardalTracker>;
    virgo?: Partial<HardalTracker>;
  }
}
