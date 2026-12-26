import "server-only";

import {
  buildCatalystOneGatewayHeaders,
  resolveCatalystOneProtectionBypass,
} from "./headers";

type GatewayEnvelope<T> = {
  success: boolean;
  data?: T;
  error?: { code?: string; message?: string };
};

export class CatalystOneGatewayError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "CatalystOneGatewayError";
    this.status = status;
    this.code = code;
  }
}

function catalystBaseUrl(): string {
  return (
    process.env.CATALYST_ONE_API_URL?.trim() ||
    process.env.NEXT_PUBLIC_CATALYST_ONE_API_URL?.trim() ||
    "http://localhost:3000"
  ).replace(/\/$/, "");
}

function gatewayKey(): string {
  const key = process.env.COMPASS_GATEWAY_API_KEY?.trim();
  if (!key) {
    throw new Error("COMPASS_GATEWAY_API_KEY is not configured.");
  }
  return key;
}

async function callCatalystOne<T>(
  path: string,
  init?: RequestInit & { journeyToken?: string | null },
): Promise<T> {
  const headers = buildCatalystOneGatewayHeaders({
    extra: init?.headers,
    gatewayKey: gatewayKey(),
    protectionBypass: resolveCatalystOneProtectionBypass(),
    journeyToken: init?.journeyToken,
  });
  if (init?.body && !headers.has("content-type") && !(init.body instanceof FormData)) {
    headers.set("content-type", "application/json");
  }

  const response = await fetch(`${catalystBaseUrl()}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  const payload = (await response.json().catch(() => null)) as GatewayEnvelope<T> | null;
  if (!response.ok || !payload?.success || payload.data === undefined) {
    const message =
      payload?.error?.message ||
      `Catalyst One gateway request failed (${response.status}).`;
    throw new CatalystOneGatewayError(message, response.status, payload?.error?.code);
  }
  return payload.data;
}

export const catalystOneGateway = {
  searchCities(query: { q?: string; id?: string }) {
    const params = new URLSearchParams();
    if (query.id) params.set("id", query.id);
    if (query.q) params.set("q", query.q);
    return callCatalystOne<{
      cities: { id: string; city: string; state: string; label: string }[];
    }>(`/api/compass/journey/cities?${params.toString()}`);
  },
  searchLenders(query: { q?: string; id?: string }) {
    const params = new URLSearchParams();
    if (query.id) params.set("id", query.id);
    if (query.q) params.set("q", query.q);
    return callCatalystOne<{
      lenders: { id: string; label: string }[];
    }>(`/api/compass/journey/lenders?${params.toString()}`);
  },
  getJourneyConfig(
    productCode: string,
    journeyVersion?: number | null,
    options?: { campaign?: string | null; requirePublished?: boolean },
  ) {
    const version =
      journeyVersion && journeyVersion > 0
        ? `&journeyVersion=${encodeURIComponent(String(journeyVersion))}`
        : "";
    const campaign = options?.campaign
      ? `&campaign=${encodeURIComponent(options.campaign)}`
      : "";
    const requirePublished = options?.requirePublished ? "&requirePublished=1" : "";
    return callCatalystOne(
      `/api/compass/journey/config?productCode=${encodeURIComponent(productCode)}${version}${campaign}${requirePublished}`,
    );
  },
  startJourney(body: unknown) {
    return callCatalystOne("/api/compass/journey/start", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  patchAnswers(journeyToken: string, body: unknown) {
    return callCatalystOne("/api/compass/journey/answers", {
      method: "PATCH",
      journeyToken,
      body: JSON.stringify(body),
    });
  },
  analyze(journeyToken: string) {
    return callCatalystOne("/api/compass/journey/analyze", {
      method: "POST",
      journeyToken,
      body: JSON.stringify({}),
    });
  },
  getLod(journeyToken: string) {
    return callCatalystOne("/api/compass/journey/lod", {
      method: "GET",
      journeyToken,
    });
  },
  resume(journeyToken: string, body?: unknown) {
    return callCatalystOne("/api/compass/journey/resume", {
      method: body ? "POST" : "GET",
      journeyToken,
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  },
  uploadDocuments(journeyToken: string, formData: FormData) {
    return callCatalystOne("/api/compass/journey/documents", {
      method: "POST",
      journeyToken,
      body: formData,
    });
  },
  submit(journeyToken: string, body: unknown) {
    return callCatalystOne("/api/compass/journey/submit", {
      method: "POST",
      journeyToken,
      body: JSON.stringify(body),
    });
  },
  requestOtp(body: unknown) {
    return callCatalystOne("/api/compass/journey/otp", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  talkToExpert(journeyToken: string) {
    return callCatalystOne("/api/compass/journey/expert", {
      method: "POST",
      journeyToken,
      body: JSON.stringify({}),
    });
  },
  startQuickCompare(body: unknown) {
    return callCatalystOne("/api/compass/quick-compare/start", {
      method: "POST",
      body: JSON.stringify(body ?? {}),
    });
  },
  quickCompareTurn(sessionToken: string, body: unknown) {
    return callCatalystOne("/api/compass/quick-compare/turn", {
      method: "POST",
      journeyToken: sessionToken,
      body: JSON.stringify(body ?? {}),
    });
  },
  resumeQuickCompare(sessionToken: string, body?: unknown) {
    return callCatalystOne("/api/compass/quick-compare/turn", {
      method: body ? "PATCH" : "GET",
      journeyToken: sessionToken,
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  },
  assistQuickCompare(sessionToken: string, body: unknown) {
    return callCatalystOne("/api/compass/quick-compare/assist", {
      method: "POST",
      journeyToken: sessionToken,
      body: JSON.stringify(body ?? {}),
    });
  },
  handoffQuickCompare(sessionToken: string, body: unknown) {
    return callCatalystOne("/api/compass/quick-compare/handoff", {
      method: "POST",
      journeyToken: sessionToken,
      body: JSON.stringify(body ?? {}),
    });
  },
  resumeQuickCompareByOtp(body: unknown) {
    return callCatalystOne("/api/compass/quick-compare/resume", {
      method: "POST",
      body: JSON.stringify(body ?? {}),
    });
  },
};
