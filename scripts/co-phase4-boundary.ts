/** Partner, COMPASS, and post-logout document checks against the disposable app. */
import { readFileSync } from "node:fs";

async function main() {
  const session = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase3-session.json", "utf8")) as {
    email: string;
    password: string;
  };
  const ledger = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase4-ledger.json", "utf8")) as {
    documentId: string;
    opportunityId: string;
    dealAId: string;
  };
  const login = await fetch("http://127.0.0.1:3018/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: session.email, password: session.password }),
  });
  const tokens = (await login.json()) as { data?: { accessToken?: string; refreshToken?: string } };
  const access = tokens.data?.accessToken ?? "";
  const refresh = tokens.data?.refreshToken ?? "";
  const logout = await fetch("http://127.0.0.1:3018/api/auth/logout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ refreshToken: refresh }),
  });
  const document = await fetch(
    `http://127.0.0.1:3018/api/enterprise-transaction-documents/binary?documentId=${ledger.documentId}&opportunityId=${ledger.opportunityId}`,
    { headers: { authorization: `Bearer ${access}` } },
  );
  const partner = await fetch("http://127.0.0.1:3018/api/partner/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "missing-partner@example.test", password: "invalid" }),
  });
  const compass = await fetch(
    `http://127.0.0.1:3018/api/compass/journey/documents?opportunityId=${ledger.opportunityId}`,
  );
  const compassConfig = await fetch("http://127.0.0.1:3018/api/compass/journey/config?product=home-loan");
  const deal = await fetch(`http://127.0.0.1:3018/api/enterprise-deals/${ledger.dealAId}`, {
    headers: { authorization: `Bearer ${access}` },
  });
  console.log(JSON.stringify({
    logout: logout.status,
    documentAfterLogout: document.status,
    dealAfterLogout: deal.status,
    unknownPartner: partner.status,
    compassDocumentsWithoutSession: compass.status,
    compassConfig: compassConfig.status,
  }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "boundary check failed");
  process.exit(1);
});
