/**
 * Checks Activity Centre rows expose customer, actor and time. Prints presence only.
 */
import { readFileSync } from "node:fs";

async function main() {
  const session = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase3-session.json", "utf8")) as {
    email: string;
    password: string;
  };
  const login = await fetch("http://127.0.0.1:3018/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: session.email, password: session.password }),
  });
  const token = ((await login.json()) as { data?: { accessToken?: string } }).data?.accessToken ?? "";
  const res = await fetch("http://127.0.0.1:3018/api/enterprise-activity/timeline?limit=5", {
    headers: { authorization: `Bearer ${token}` },
  });
  const body = (await res.json()) as {
    data?: { items?: Array<Record<string, unknown>> };
    error?: { code?: string };
  };
  const items = body.data?.items ?? [];
  const sample = items[0] ?? {};
  console.log(JSON.stringify({
    status: res.status,
    code: body.error?.code || "",
    rows: items.length,
    customerHeading: typeof sample.customerHeading === "string" && sample.customerHeading.trim().length > 0,
    attributionPrimary: typeof sample.attributionPrimary === "string" && sample.attributionPrimary.trim().length > 0,
    displayTime: typeof sample.displayTime === "string" && sample.displayTime.trim().length > 0,
    displayDate: typeof sample.displayDate === "string" && sample.displayDate.trim().length > 0,
    activityHeading: typeof sample.activityHeading === "string" && sample.activityHeading.trim().length > 0,
  }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "activity shape failed");
  process.exit(1);
});
