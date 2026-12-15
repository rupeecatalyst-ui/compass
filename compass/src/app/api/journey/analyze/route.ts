import { NextResponse } from "next/server";
import { catalystOneGateway } from "@/lib/catalyst-one-gateway/server";
import { isolatedTechnicalFixture, TECHNICAL_FIXTURE_HEADER } from "@/lib/technical-fixtures";

function readToken(request: Request): string | null {
  const auth = request.headers.get("authorization")?.trim();
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return request.headers.get("x-compass-journey-token")?.trim() || null;
}

export async function POST(request: Request) {
  const token = readToken(request);
  if (!token) return NextResponse.json({ error: "Missing journey session" }, { status: 401 });
  const fixture = isolatedTechnicalFixture({
    enabled: process.env.COMPASS_TECHNICAL_FIXTURES === "isolated",
    label: request.headers.get(TECHNICAL_FIXTURE_HEADER),
  });
  if (fixture) {
    return NextResponse.json(fixture, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const data = await catalystOneGateway.analyze(token);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Analysis unavailable.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
