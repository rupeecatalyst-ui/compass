import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import type { ApiResponse } from "@/types/api";
import type { DocumentRegistryCategory } from "@/types/enterprise-document-registry";
import { documentRegistryService } from "@server/services/document-registry/document-registry.service";
import {
  documentRegistryPersistenceGuard,
  mapRouteError,
  parseListQuery,
  requireDocumentRegistryAdmin,
  resolveActorDisplayName,
} from "../_lib/route-utils";

export async function GET(request: Request) {
  try {
    documentRegistryPersistenceGuard();
    requireAccessToken(request);
    const url = new URL(request.url);
    const result = await documentRegistryService.queryTypes({
      ...parseListQuery(url),
      category:
        (url.searchParams.get("category") as DocumentRegistryCategory | "all") ?? "all",
    });
    return successResponse(result);
  } catch (err) {
    const mapped = mapRouteError(err);
    if (mapped.status === 401) {
      return fromAuthError(mapped as { status: number; body: ApiResponse<unknown> });
    }
    return errorResponse(500, "DOCUMENT_TYPE_QUERY_FAILED", "Failed to query document types");
  }
}

export async function POST(request: Request) {
  try {
    documentRegistryPersistenceGuard();
    const actor = requireAccessToken(request);
    requireDocumentRegistryAdmin(actor);
    const body = await request.json();

    const created = await documentRegistryService.createType(
      {
        code: String(body.code ?? ""),
        label: String(body.label ?? ""),
        description: body.description ? String(body.description) : undefined,
        category: body.category,
        sortOrder: body.sortOrder !== undefined ? Number(body.sortOrder) : undefined,
        status: body.status,
        enabled: body.enabled,
        notes: body.notes ? String(body.notes) : undefined,
        createdBy: actor.userId,
        masterScope: body.masterScope === "organization" ? "organization" : "loan",
        mandatory: Boolean(body.mandatory),
        requirementPeriod: body.requirementPeriod ? String(body.requirementPeriod) : null,
        applicableProductCodes: Array.isArray(body.applicableProductCodes)
          ? body.applicableProductCodes.map(String)
          : [],
        applicableBorrowerProfiles: Array.isArray(body.applicableBorrowerProfiles)
          ? body.applicableBorrowerProfiles.map(String)
          : [],
        applicableConstitutions: Array.isArray(body.applicableConstitutions)
          ? body.applicableConstitutions.map(String)
          : [],
        applicabilityAllProducts: Boolean(body.applicabilityAllProducts),
        applicabilityAllBorrowerProfiles: Boolean(body.applicabilityAllBorrowerProfiles),
        applicabilityAllConstitutions: Boolean(body.applicabilityAllConstitutions),
        lodRules: body.lodRules && typeof body.lodRules === "object" ? body.lodRules : null,
        customMetadata:
          body.customMetadata && typeof body.customMetadata === "object" ? body.customMetadata : null,
      },
      await resolveActorDisplayName(actor.userId),
    );
    return successResponse(created, 201);
  } catch (err) {
    const mapped = mapRouteError(err);
    if (mapped.status === 401 || mapped.status === 403) {
      return fromAuthError(mapped as { status: number; body: ApiResponse<unknown> });
    }
    const message = err instanceof Error ? err.message : "Failed to create document type";
    return errorResponse(400, "DOCUMENT_TYPE_CREATE_FAILED", message);
  }
}
