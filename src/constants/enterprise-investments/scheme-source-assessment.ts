/**
 * Scheme-source assessment for the Mutual Fund catalogue.
 * Ingestion stays off until management approves one source.
 * None of these records is an approved scheme.
 */
export const SCHEME_CATALOGUE_INGESTION_ENABLED = false;

export const SCHEME_SOURCE_ASSESSMENT = [
  {
    sourceId: "internal_registration",
    owner: "Catalyst One administrator",
    coverage: "Facts typed onto an inactive draft. This is not a scheme universe.",
    identifierStability: "The organisation scheme code is the registry key. ISIN and AMFI scheme code are stored only when supplied.",
    refresh: "No refresh. Verification time stays empty.",
    licence: "Internal record. No external data licence.",
    freshness: "Unverified.",
    failureHandling: "A repeated scheme code returns the existing row. A repeated ISIN or AMFI code is rejected.",
    history: "A factual change on a draft increments the catalogue version and writes a scheme audit.",
    approvedForCatalogue: false,
  },
  {
    sourceId: "amfi_scheme_master",
    owner: "Association of Mutual Funds in India",
    coverage: "Published scheme and NAV information. No feed is connected.",
    identifierStability: "AMFI publishes scheme codes and ISINs. This registry does not download them.",
    refresh: "AMFI publishes NAV on business days. No schedule is configured here.",
    licence: "A commercial catalogue needs a recorded licence decision. None is recorded.",
    freshness: "Not available.",
    failureHandling: "No ingestion job exists, so a source failure cannot write scheme rows.",
    history: "Not connected.",
    approvedForCatalogue: false,
  },
  {
    sourceId: "rta_cams_kfin",
    owner: "CAMS and KFintech, under a distributor agreement",
    coverage: "Registrar scheme and transaction masters. No feed is present in this codebase.",
    identifierStability: "RTA codes are not stored and are not treated as the registry scheme code.",
    refresh: "Agreement-specific. None is configured.",
    licence: "Empanelment data terms are not recorded.",
    freshness: "Not available.",
    failureHandling: "No ingestion job exists.",
    history: "Not connected.",
    approvedForCatalogue: false,
  },
  {
    sourceId: "efl_mutual_fund_master",
    owner: "Enterprise Foundation Library architecture seed",
    coverage: "Sample entry efl-mf-001, labelled HDFC Mutual Fund. It is an AMC sample, not a scheme.",
    identifierStability: "MF-AMC-001 is not a scheme code, ISIN, or AMFI scheme code.",
    refresh: "Not a live source.",
    licence: "Architecture seed only.",
    freshness: "Not applicable.",
    failureHandling: "Scheme registration does not read this seed.",
    history: "Not a catalogue version.",
    approvedForCatalogue: false,
  },
] as const;
