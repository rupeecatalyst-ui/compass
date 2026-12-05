import type { Prisma } from "@prisma/client";
import type { EpdePolicy, EpdePolicyVersion } from "@/types/enterprise-policy-decision-engine";
import {
  investmentPolicyHash,
  mutualFundDistributionDraft,
  MF_DISTRIBUTION_POLICY_CODE,
} from "@/lib/enterprise-investments/distribution-policy";
import { prisma } from "@server/lib/prisma";

export type StoredInvestmentPolicy = {
  policy: EpdePolicy;
  version: EpdePolicyVersion;
  policyHash: string;
  versionHash: string;
};

function asPolicy(value: Prisma.JsonValue): EpdePolicy {
  return value as unknown as EpdePolicy;
}

function asVersion(value: Prisma.JsonValue): EpdePolicyVersion {
  return value as unknown as EpdePolicyVersion;
}

/**
 * Organisation-scoped EPDE documents. Investment approval must use this store.
 * The in-memory EPDE port is not consulted.
 */
export const epdePrismaStore = {
  async readPolicy(organizationId: string, policyCode: string): Promise<StoredInvestmentPolicy | null> {
    const policy = await prisma.enterpriseEpdePolicy.findUnique({
      where: { organizationId_policyCode: { organizationId, policyCode } },
      include: { versions: { orderBy: [{ versionMajor: "desc" }, { versionMinor: "desc" }], take: 1 } },
    });
    const version = policy?.versions[0];
    if (!policy || !version) return null;
    return {
      policy: asPolicy(policy.definition),
      version: asVersion(version.definition),
      policyHash: policy.definitionHash,
      versionHash: version.definitionHash,
    };
  },

  async readPublishedPolicy(organizationId: string, policyCode: string): Promise<StoredInvestmentPolicy | null> {
    const stored = await this.readPolicy(organizationId, policyCode);
    if (!stored) return null;
    if (stored.policy.lifecycleStatus !== "published" || stored.version.lifecycleStatus !== "published") return null;
    return stored;
  },

  async ensureDistributionDraft(organizationId: string, actorId: string): Promise<StoredInvestmentPolicy> {
    const existing = await this.readPolicy(organizationId, MF_DISTRIBUTION_POLICY_CODE);
    if (existing) return existing;
    const draft = mutualFundDistributionDraft(organizationId, actorId);
    const policyHash = investmentPolicyHash(draft.policy);
    const versionHash = investmentPolicyHash(draft.version);
    await prisma.$transaction(async (tx) => {
      const policy = await tx.enterpriseEpdePolicy.create({
        data: {
          id: draft.policy.id,
          organizationId,
          policyCode: draft.policy.policyCode,
          lifecycleStatus: "draft",
          definition: draft.policy as unknown as Prisma.InputJsonValue,
          definitionHash: policyHash,
          createdBy: actorId,
        },
      });
      await tx.enterpriseEpdePolicyVersion.create({
        data: {
          id: draft.version.id,
          organizationId,
          policyId: policy.id,
          versionMajor: draft.version.versionMajor,
          versionMinor: draft.version.versionMinor,
          lifecycleStatus: "draft",
          definition: draft.version as unknown as Prisma.InputJsonValue,
          definitionHash: versionHash,
          createdBy: actorId,
        },
      });
      await tx.enterpriseEpdePolicyAudit.create({
        data: {
          organizationId,
          policyId: policy.id,
          action: "policy_draft_recorded",
          actorUserId: actorId,
          detail: { policyCode: policy.policyCode, lifecycleStatus: "draft", published: false },
        },
      });
    });
    const stored = await this.readPolicy(organizationId, MF_DISTRIBUTION_POLICY_CODE);
    if (!stored) throw new Error("The distribution policy draft could not be read after it was stored.");
    return stored;
  },

  async recordPublicationDenial(organizationId: string, actorId: string) {
    const policy = await prisma.enterpriseEpdePolicy.findUnique({
      where: { organizationId_policyCode: { organizationId, policyCode: MF_DISTRIBUTION_POLICY_CODE } },
    });
    if (!policy) return null;
    await prisma.enterpriseEpdePolicyAudit.create({
      data: {
        organizationId,
        policyId: policy.id,
        action: "policy_publication_denied",
        actorUserId: actorId,
        detail: { lifecycleStatus: policy.lifecycleStatus, result: "denied" },
      },
    });
    return policy;
  },

  /**
   * A published version cannot be replaced. A draft is also left unchanged by a second write.
   */
  async rejectVersionReplacement(organizationId: string, policyCode: string, replacement: EpdePolicyVersion) {
    const current = await prisma.enterpriseEpdePolicyVersion.findFirst({
      where: { organizationId, policy: { policyCode } },
      orderBy: [{ versionMajor: "desc" }, { versionMinor: "desc" }],
    });
    if (!current) throw new Error("Investment policy version not found.");
    const nextHash = investmentPolicyHash(replacement);
    if (current.lifecycleStatus === "published" && nextHash !== current.definitionHash) {
      throw new Error("A published investment policy version is immutable.");
    }
    if (nextHash !== current.definitionHash) {
      throw new Error("An existing investment policy version cannot be overwritten.");
    }
    return current;
  },
};
