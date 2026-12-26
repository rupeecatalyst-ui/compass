import { NextResponse } from "next/server";
import { catalystOneGateway } from "@/lib/catalyst-one-gateway/server";
import { customerSafeError, rejectCrossOrigin } from "@/lib/public-request-guard";

function readToken(request: Request): string | null {
  const auth = request.headers.get("authorization")?.trim();
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return null;
}

export async function POST(request: Request) {
  const blocked = rejectCrossOrigin(request);
  if (blocked) return blocked;
  const token = readToken(request);
  if (!token) return NextResponse.json({ error: "Missing session" }, { status: 401 });
  try {
    const data = await catalystOneGateway.quickCompareTurn(token, await request.json());
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ error: customerSafeError(error, "Unable to continue.") }, { status: 400 });
  }
}

export async function GET(request: Request) {
  const token = readToken(request);
  if (!token) return NextResponse.json({ error: "Missing session" }, { status: 401 });
  try {
    const data = await catalystOneGateway.resumeQuickCompare(token);
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ error: customerSafeError(error, "Unable to resume.") }, { status: 404 });
  }
}

export async function PATCH(request: Request) {
  const blocked = rejectCrossOrigin(request);
  if (blocked) return blocked;
  const token = readToken(request);
  if (!token) return NextResponse.json({ error: "Missing session" }, { status: 401 });
  try {
    const body = await request.json().catch(() => ({}));
    const data = await catalystOneGateway.resumeQuickCompare(token, body);
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ error: customerSafeError(error, "Unable to resume.") }, { status: 404 });
  }
}
