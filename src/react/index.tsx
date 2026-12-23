"use client";

import React, { useEffect, type ReactNode } from "react";
import {
  consent,
  consentStatus,
  identify,
  init,
  pageview,
  track,
} from "../loader";
import type { InitOptions } from "../types";

export type HardalProviderProps = InitOptions & {
  children?: ReactNode;
};

export function HardalProvider({
  children,
  host,
  tenantId,
  sourceId,
  autoTrack,
  spa,
  consent: consentValue,
  nonce,
}: HardalProviderProps) {
  useEffect(() => {
    void init({
      host,
      tenantId,
      sourceId,
      autoTrack,
      spa,
      consent: consentValue,
      nonce,
    });
  }, [host, tenantId, sourceId, autoTrack, spa, consentValue, nonce]);

  return React.createElement(React.Fragment, null, children);
}

export function useHardal() {
  return {
    init,
    track,
    pageview,
    identify,
    consent,
    consentStatus,
  };
}

export type {
  ConsentStatusValue,
  ConsentValue,
  HardalErrorCode,
  HardalFailure,
  HardalResult,
  HardalSuccess,
  InitOptions,
} from "../types";
