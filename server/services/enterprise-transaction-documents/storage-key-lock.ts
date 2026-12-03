/**
 * R07-D — Writers that store an existing document object key must take the same
 * transaction advisory lock as replacement cleanup. A key is referenceable only
 * while a document or its Postgres blob still owns it.
 */
import { prisma } from "@server/lib/prisma";
import type { Prisma } from "@prisma/client";

export function isEnterpriseDocumentObjectKey(storageKey: string | null | undefined): boolean {
  return String(storageKey || "").trim().startsWith("etd/");
}

export async function storageKeyStillOwned(
  tx: Prisma.TransactionClient,
  storageKey: string,
): Promise<boolean> {
  const [documents, blobs] = await Promise.all([
    tx.enterpriseTransactionDocument.count({ where: { storageKey } }),
    tx.enterpriseDocumentObjectBlob.count({ where: { storageKey } }),
  ]);
  return documents + blobs > 0;
}

export function retiredStorageKeyError(): Error & { statusCode: number; code: string } {
  return Object.assign(new Error("That stored file is no longer available."), {
    statusCode: 409,
    code: "STORAGE_KEY_RETIRED",
  });
}

export async function withOwnedStorageKey<T>(
  storageKey: string | null | undefined,
  write: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  const key = String(storageKey || "").trim();
  if (!isEnterpriseDocumentObjectKey(key)) {
    return prisma.$transaction((tx) => write(tx));
  }
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
    if (!(await storageKeyStillOwned(tx, key))) throw retiredStorageKeyError();
    return write(tx);
  });
}
