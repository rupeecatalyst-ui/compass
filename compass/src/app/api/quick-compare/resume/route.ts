import { NextResponse } from "next/server";
import { catalystOneGateway } from "@/lib/catalyst-one-gateway/server";
import { customerSafeError, rejectCrossOrigin } from "@/lib/public-request-guard";

export async function POST(request: Request) {
  const blocked = rejectCrossOrigin(request);
  if (blocked) return blocked;
  try {
    const data = await catalystOneGateway.resumeQuickCompareByOtp(await request.json());
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ error: customerSafeError(error, "Unable to resume.") }, { status: 400 });
  }
}
