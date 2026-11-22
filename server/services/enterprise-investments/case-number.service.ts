import { Prisma } from "@prisma/client";
import { investmentCaseReference } from "@/lib/enterprise-investments/case-rules";
import { prisma } from "@server/lib/prisma";

function dayKey(now: Date): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const day = String(now.getUTCDate()).padStart(2, "0");
  return `${year}${month}${day}`;
}

/** Allocates the next Investment Case reference for one organisation and UTC day. */
export async function allocateInvestmentCaseReference(organizationId: string, now = new Date()): Promise<string> {
  const key = dayKey(now);
  const rows = await prisma.$queryRaw<Array<{ next_value: number }>>(Prisma.sql`
    INSERT INTO "enterprise_investment_case_number_sequences"
      ("organization_id", "day_key", "next_value", "updated_at")
    VALUES (${organizationId}, ${key}, 2, CURRENT_TIMESTAMP)
    ON CONFLICT ("organization_id", "day_key")
    DO UPDATE SET
      "next_value" = "enterprise_investment_case_number_sequences"."next_value" + 1,
      "updated_at" = CURRENT_TIMESTAMP
    RETURNING "next_value"
  `);
  const issued = Number(rows[0]?.next_value ?? 0) - 1;
  if (!Number.isInteger(issued) || issued < 1) {
    throw new Error("Investment case reference could not be allocated.");
  }
  return investmentCaseReference(issued, now);
}
