/** Confirms the restarted disposable app still returns the journey records. */
import { readFileSync } from "node:fs";

async function main() {
  const session = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase3-session.json", "utf8")) as {
    email: string;
    password: string;
  };
  const ledger = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase4-ledger.json", "utf8")) as {
    dealAId: string;
    documentId: string;
    opportunityId: string;
    caseId: string;
  };
  const login = await fetch("http://127.0.0.1:3018/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: session.email, password: session.password }),
  });
  const token = ((await login.json()) as { data?: { accessToken?: string } }).data?.accessToken ?? "";
  const headers = { authorization: `Bearer ${token}` };
  const deal = await fetch(`http://127.0.0.1:3018/api/enterprise-deals/${ledger.dealAId}`, { headers });
  const dealBody = (await deal.json()) as { data?: { lifecycleStatus?: string } };
  const document = await fetch(
    `http://127.0.0.1:3018/api/enterprise-transaction-documents/binary?documentId=${ledger.documentId}&opportunityId=${ledger.opportunityId}`,
    { headers },
  );
  const bytes = (await document.arrayBuffer()).byteLength;
  const accounting = await fetch(
    `http://127.0.0.1:3018/api/commercial-accounting?view=case&caseId=${ledger.caseId}`,
    { headers },
  );
  const old = await fetch("http://127.0.0.1:3018/api/auth/me", {
    headers: { authorization: "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.invalid" },
  });
  console.log(JSON.stringify({
    login: login.status,
    deal: deal.status,
    lifecycle: dealBody.data?.lifecycleStatus || "",
    document: document.status,
    documentBytes: bytes,
    accounting: accounting.status,
    staleToken: old.status,
  }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "restart check failed");
  process.exit(1);
});
