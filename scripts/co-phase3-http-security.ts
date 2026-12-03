/**
 * Listening HTTP checks against the disposable release server.
 * Prints status codes only. Does not print tokens or passwords.
 */
import { readFileSync } from "node:fs";

const base = "http://127.0.0.1:3018";
const session = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase3-session.json", "utf8")) as {
  email: string;
  password: string;
};

async function main() {
async function statusOf(path: string, init?: RequestInit): Promise<number> {
  const response = await fetch(`${base}${path}`, init);
  return response.status;
}

const unauth = await statusOf("/api/enterprise-deals");
const loginResponse = await fetch(`${base}/api/auth/login`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: session.email, password: session.password }),
});
const loginBody = (await loginResponse.json()) as {
  data?: { accessToken?: string };
  accessToken?: string;
};
const token = loginBody.data?.accessToken ?? loginBody.accessToken ?? "";
const auth = token
  ? { authorization: `Bearer ${token}` }
  : undefined;
const authedList = auth ? await statusOf("/api/enterprise-deals", { headers: auth }) : 0;
const forged = auth
  ? await statusOf("/api/enterprise-transaction-documents?organizationId=org-not-rupee-catalyst", { headers: auth })
  : 0;

console.log(
  JSON.stringify({
    unauthenticatedDeals: unauth,
    login: loginResponse.status,
    tokenIssued: Boolean(token),
    authenticatedDeals: authedList,
    forgedOrganization: forged,
  }),
);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "http check failed");
  process.exit(1);
});
