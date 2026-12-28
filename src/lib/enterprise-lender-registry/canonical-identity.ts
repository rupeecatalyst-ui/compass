import { normalizeLenderNameKey } from "@/lib/enterprise-lender-registry/normalize";

export type LenderIdentityRecord = {
  id: string;
  code: string;
  label: string;
  displayName?: string | null;
  legalName?: string | null;
  shortName?: string | null;
  aliases?: readonly string[] | null;
  isDeleted?: boolean;
  deletionReason?: string | null;
};

export type CanonicalLenderIdentity =
  | { status: "resolved"; lenderId: string; matchedBy: "id" | "code" | "alias" | "merge" }
  | { status: "ambiguous"; lenderIds: string[] }
  | { status: "unresolved" };

const MERGED_INTO = /^CO-ARCH-004 duplicate merge into (\S+)$/;

function survivorOf(row: LenderIdentityRecord, directory: readonly LenderIdentityRecord[]): LenderIdentityRecord | null {
  const seen = new Set<string>();
  let current: LenderIdentityRecord | undefined = row;
  while (current?.isDeleted) {
    if (seen.has(current.id)) return null;
    seen.add(current.id);
    const code: string | undefined = MERGED_INTO.exec(current.deletionReason?.trim() ?? "")?.[1];
    current = code ? directory.find((item) => item.code === code) : undefined;
  }
  return current ?? null;
}

/**
 * Resolve a captured lender reference to one Enterprise Lender Registry id.
 * Only the registry id, the registry code and the names or aliases recorded on
 * the registry row are accepted. A reference shared by several institutions is ambiguous.
 */
export function resolveCanonicalLenderIdentity(
  reference: string | null | undefined,
  directory: readonly LenderIdentityRecord[],
): CanonicalLenderIdentity {
  const raw = (reference ?? "").trim().replace(/^lender:/i, "");
  if (!raw) return { status: "unresolved" };

  const byId = directory.find((row) => row.id === raw);
  if (byId) {
    const survivor = survivorOf(byId, directory);
    if (!survivor) return { status: "unresolved" };
    return { status: "resolved", lenderId: survivor.id, matchedBy: survivor.id === byId.id ? "id" : "merge" };
  }

  const active = directory.filter((row) => !row.isDeleted);
  const byCode = active.filter((row) => row.code.toLowerCase() === raw.toLowerCase());
  if (byCode.length === 1) return { status: "resolved", lenderId: byCode[0]!.id, matchedBy: "code" };
  if (byCode.length > 1) return { status: "ambiguous", lenderIds: byCode.map((row) => row.id) };

  const key = normalizeLenderNameKey(raw);
  if (!key) return { status: "unresolved" };
  const matches = active.filter((row) =>
    [row.label, row.displayName, row.legalName, row.shortName, ...(row.aliases ?? [])].some(
      (name) => Boolean(name) && normalizeLenderNameKey(name!) === key,
    ),
  );
  if (matches.length === 1) return { status: "resolved", lenderId: matches[0]!.id, matchedBy: "alias" };
  if (matches.length > 1) return { status: "ambiguous", lenderIds: matches.map((row) => row.id) };
  return { status: "unresolved" };
}
