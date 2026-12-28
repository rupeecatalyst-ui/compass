"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useDiscovery } from "@/components/home-loan-experience/discovery/discovery-context";
import { GovernedMonetaryQuestion } from "@/components/home-loan-experience/discovery/governed-monetary-question";
import { JourneyValueSlider } from "@/components/home-loan-experience/discovery/premium-slider";
import { resolveSliderBounds, serialiseSliderValue, sliderValueError } from "@/lib/journey-slider";
import {
  DiscoveryQuestionFrame,
  GOVERNED_CONTROL,
} from "@/components/home-loan-experience/discovery/discovery-question-frame";
import { discoveryCopy } from "@/config/home-loan-discovery";
import { notReadyOpenFieldIds, storedAnswerHidesQuestion } from "@/lib/configured-stage-questions";
import { assessmentOutcomeFromExistingFields } from "@/lib/advantage-navigation";
import { isGovernedMonetaryField } from "@/lib/governed-monetary-answer";
import { unsupportedRequiredFieldDiagnostic } from "@/lib/published-field-diagnostic";
import {
  clearInapplicablePublishedAnswers,
  clearIncompatibleOccupationAnswer,
  governedConditionMatches,
  presentProfileField,
  governedFieldVisible,
  isOccupationFieldId,
  occupationOptionsForEmployment,
  occupationQuestionLabel,
  resolveMonthlyIncomeBounds,
  resolveRequestedAmountBounds,
  type CompassJourneyConfigField,
} from "@/lib/journey-config";
import { cn } from "@/lib/utils";

function visible(field: CompassJourneyConfigField, answers: Record<string, string>): boolean {
  return governedFieldVisible(field, answers);
}

function presentedLabel(
  field: CompassJourneyConfigField,
  answers: { fieldLabels?: Record<string, string>; fieldAnswers?: Record<string, string> },
): string {
  if (field.fieldId === "outstandingLoanAmount") {
    const lender = answers.fieldLabels?.currentLendingInstitution?.trim();
    if (lender) return `What is your outstanding loan amount with ${lender}?`;
  }
  if (isOccupationFieldId(field.fieldId) && !field.profileVariants?.length) {
    return occupationQuestionLabel(field, answers.fieldAnswers?.employmentTypeCode);
  }
  return field.label;
}

function presentedOptions(
  field: CompassJourneyConfigField,
  bag: Record<string, string>,
): CompassJourneyConfigField["options"] {
  const source = isOccupationFieldId(field.fieldId)
    ? occupationOptionsForEmployment(field.options, bag.employmentTypeCode)
    : (field.options ?? []);
  const options = source.filter((option) => {
    if (!option.applicableFacilityTypes?.length) return true;
    if ((bag.hasExistingFacilities ?? "") !== "yes") return false;
    const facilities = bag.existingFacilities ?? "";
    return option.applicableFacilityTypes.some((type) => facilities.includes(`"${type}"`));
  });
  if (field.fieldId !== "repaymentHistory") return options;
  const emi = Number((bag.existingMonthlyEmi ?? "").replace(/,/g, ""));
  const mortgaged = bag.existingMortgage === "yes";
  const existingBusinessLoans = bag.hasExistingBusinessLoans === "yes" || bag.hasExistingFacilities === "yes";
  if (mortgaged || existingBusinessLoans || (Number.isFinite(emi) && emi > 0)) {
    return options.filter((option) => option.value !== "no_existing_loans");
  }
  return options;
}

type RepeatableRow = { id: string; lenderLabel?: string } & Record<string, string>;

function RepeatableLoansQuestion({
  label,
  helpText,
  value,
  repeatableFields,
  onCommit,
}: {
  label: string;
  helpText?: string;
  value: string;
  repeatableFields?: CompassJourneyConfigField["children"];
  onCommit: (next: string) => void;
}) {
  const fields: NonNullable<CompassJourneyConfigField["children"]> = repeatableFields?.length
    ? repeatableFields
    : [
        { fieldId: "lenderId", label: "Who is your existing lender?", fieldType: "searchable_master" },
        { fieldId: "originalAmount", label: "What is your loan amount?", fieldType: "currency" },
      ];
  const initial = useMemo<RepeatableRow[]>(() => {
    try {
      const parsed = JSON.parse(value) as RepeatableRow[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [value]);
  const [rows, setRows] = useState<RepeatableRow[]>(() =>
    initial.length
      ? initial
      : [{ id: "entry-1", ...Object.fromEntries(fields.map((child) => [child.fieldId, ""])) }],
  );
  const [query, setQuery] = useState("");
  const [lenders, setLenders] = useState<Array<{ id: string; label: string }>>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    if (query.trim().length < 2) {
      setLenders([]);
      return;
    }
    const handle = window.setTimeout(() => {
      void fetch(`/api/journey/lenders?q=${encodeURIComponent(query.trim())}`)
        .then((response) => (response.ok ? response.json() : { lenders: [] }))
        .then((body: { lenders?: Array<{ id: string; label: string }> }) =>
          setLenders(Array.isArray(body.lenders) ? body.lenders : []),
        )
        .catch(() => setLenders([]));
    }, 250);
    return () => window.clearTimeout(handle);
  }, [query]);

  function commit(next: RepeatableRow[]) {
    setRows(next);
  }
  const childShown = (child: NonNullable<typeof repeatableFields>[number], row: RepeatableRow) =>
    !child.visibleWhen || governedConditionMatches(child.visibleWhen, row);
  const complete = rows.length > 0 && rows.every((row) => fields.every((child) => {
    if (!childShown(child, row)) return true;
    const entered = (row[child.fieldId] ?? "").trim();
    if (!entered) return false;
    if (!child.slider) return true;
    return !sliderValueError(resolveSliderBounds({ ...child, slider: child.slider }, row), Number(entered));
  }));

  return (
    <DiscoveryQuestionFrame
      label={label}
      helpText={helpText}
      action={{ label: "Continue", disabled: !complete, onClick: () => onCommit(JSON.stringify(rows)) }}
    >
      <div className="space-y-3">
        {rows.map((row) => (
          <div key={row.id} className="space-y-2 rounded-2xl border border-white/[0.08] p-4">
            {fields.filter((child) => childShown(child, row)).map((child) => child.fieldType === "searchable_master" ? (
              <div key={child.fieldId}>
                <input
                  value={activeId === `${row.id}:${child.fieldId}` ? query : row.lenderLabel ?? row[child.fieldId] ?? ""}
                  onChange={(event) => {
                    setActiveId(`${row.id}:${child.fieldId}`);
                    setQuery(event.target.value);
                  }}
                  placeholder="Search lender"
                  className={cn(GOVERNED_CONTROL, "px-4")}
                  aria-label={child.label}
                />
                {activeId === `${row.id}:${child.fieldId}`
                  ? lenders.map((lender) => (
                      <button
                        key={lender.id}
                        type="button"
                        className="w-full rounded-2xl border border-white/[0.08] p-3 text-left text-sm"
                        onClick={() => {
                          commit(rows.map((item) => item.id === row.id ? { ...item, [child.fieldId]: lender.id, lenderLabel: lender.label } : item));
                          setQuery("");
                          setActiveId(null);
                        }}
                      >
                        {lender.label}
                      </button>
                    ))
                  : null}
              </div>
            ) : child.options?.length ? (
              <select
                key={child.fieldId}
                aria-label={child.label}
                className={cn(GOVERNED_CONTROL, "px-4")}
                value={row[child.fieldId] ?? ""}
                onChange={(event) => commit(rows.map((item) => item.id === row.id ? { ...item, [child.fieldId]: event.target.value } : item))}
              >
                <option value="">{child.label}</option>
                {child.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            ) : child.slider ? (
              <div key={child.fieldId} className="space-y-2 pt-2">
                <p className="text-sm text-muted-foreground">{child.label}</p>
                <JourneyValueSlider
                  compact
                  bounds={resolveSliderBounds({ ...child, slider: child.slider }, row)}
                  label={child.label}
                  value={(row[child.fieldId] ?? "").trim() ? Number(row[child.fieldId]) : null}
                  onChange={(next) =>
                    commit(rows.map((item) => item.id === row.id
                      ? { ...item, [child.fieldId]: next == null || !child.slider ? "" : serialiseSliderValue(child.slider.unit, next) }
                      : item))
                  }
                />
              </div>
            ) : (
              <input
                key={child.fieldId}
                value={row[child.fieldId] ?? ""}
                onChange={(event) => commit(rows.map((item) => item.id === row.id ? { ...item, [child.fieldId]: event.target.value } : item))}
                inputMode={child.fieldType === "currency" || child.fieldType === "number" ? "numeric" : "text"}
                placeholder={child.label}
                className={cn(GOVERNED_CONTROL, "px-4")}
                aria-label={child.label}
              />
            ))}
            <button type="button" className="text-sm text-white/70" onClick={() => commit(rows.filter((item) => item.id !== row.id))}>
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          className="w-full rounded-2xl border border-white/[0.08] p-4 text-sm font-medium"
          onClick={() => commit([...rows, { id: `entry-${rows.length + 1}-${Date.now()}`, ...Object.fromEntries(fields.map((child) => [child.fieldId, ""])) }])}
        >
          {fields.some((child) => child.fieldId === "originalAmount")
            ? rows.length ? "Add Another Loan" : "Add a Loan"
            : rows.length ? "Add Another" : "Add"}
        </button>
      </div>
    </DiscoveryQuestionFrame>
  );
}

function SliderQuestion({
  field,
  label,
  answers,
  required: isRequired,
  onCommit,
  onSkip,
}: {
  field: CompassJourneyConfigField & { slider: NonNullable<CompassJourneyConfigField["slider"]> };
  label: string;
  answers: Record<string, string>;
  required: boolean;
  onCommit: (value: string) => void;
  onSkip: () => void;
}) {
  const bounds = useMemo(() => resolveSliderBounds(field, answers), [field, answers]);
  const [value, setValue] = useState<number | null>(() => {
    const stored = (answers[field.fieldId] ?? "").replace(/,/g, "").trim();
    const parsed = stored ? Number(stored) : NaN;
    return Number.isFinite(parsed) ? parsed : null;
  });
  const invalid = value == null || Boolean(sliderValueError(bounds, value));
  return (
    <DiscoveryQuestionFrame
      label={label}
      helpText={field.helpText}
      action={{
        label: "Continue",
        disabled: invalid,
        onClick: () => {
          if (value != null && !invalid) onCommit(serialiseSliderValue(bounds.unit, value));
        },
      }}
      skip={isRequired ? null : { onClick: onSkip }}
    >
      <JourneyValueSlider bounds={bounds} value={value} onChange={setValue} label={label} />
    </DiscoveryQuestionFrame>
  );
}

function required(field: CompassJourneyConfigField, answers: Record<string, string>): boolean {
  if (!visible(field, answers)) return false;
  if (field.notRequiredWhenFilled?.some((key) => (answers[key] ?? "").trim())) return false;
  if (field.requiredWhen) return governedConditionMatches(field.requiredWhen, answers);
  if (field.requiredWhenField) {
    return (field.requiredWhenValues ?? []).includes(answers[field.requiredWhenField] ?? "");
  }
  return field.required;
}

type CityHit = { id: string; city: string; state: string; label: string };

export function DiscoveryConfiguredQuestions({
  purpose,
  stageId,
  fieldId,
}: {
  purpose?: "recommendation" | "application";
  stageId?: string;
  fieldId?: string;
}) {
  const {
    journeyConfig,
    answers,
    setFieldAnswer,
    goNext,
    nudgeCompass,
    intelligence,
    revisitedFieldId,
    setRevisitedFieldId,
    setActiveFieldId,
  } = useDiscovery();
  const [draft, setDraft] = useState("");
  const [multiDraft, setMultiDraft] = useState<string[] | null>(null);
  const [optionQuery, setOptionQuery] = useState("");
  const [cities, setCities] = useState<CityHit[]>([]);
  const [lenders, setLenders] = useState<Array<{ id: string; label: string }>>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [reviewedOpenFields, setReviewedOpenFields] = useState<string[]>([]);
  const openFieldIds = useMemo(() => {
    const outcome =
      intelligence?.assessmentOutcome ??
      assessmentOutcomeFromExistingFields({
        recommendationsStatus: intelligence?.recommendationsStatus,
        lenderCount: intelligence?.lenders.length ?? 0,
        assistedOffer: Boolean(intelligence?.assistedOffer),
      });
    return notReadyOpenFieldIds({
      assessmentOutcome: outcome,
      missingPublicFieldKeys: intelligence?.missingPublicFieldKeys,
    });
  }, [intelligence]);
  const bag = useMemo(() => answers.fieldAnswers ?? {}, [answers.fieldAnswers]);
  const monetaryControl = (journeyConfig?.journeyVersion ?? 0) >= 2;

  const fields = useMemo(() => {
    const all = [...(journeyConfig?.fields ?? [])].sort(
      (a, b) => (a.sequence ?? 0) - (b.sequence ?? 0),
    );
    if (fieldId) return all.filter((item) => item.fieldId === fieldId);
    if (stageId) {
      const staged = all.filter((item) => item.stageId === stageId);
      if (staged.length) return staged;
    }
    return all.filter((item) => item.purpose === purpose);
  }, [fieldId, journeyConfig?.fields, purpose, stageId]);

  const advancedEmptyStage = useRef<string | null>(null);
  const saveInFlight = useRef(false);
  const questionStillOpen = (
    item: CompassJourneyConfigField,
    bagAnswers: Record<string, string>,
    reviewed: readonly string[],
  ) => {
    if (!visible(item, bagAnswers) || skipped.includes(item.fieldId)) return false;
    if (storedAnswerHidesQuestion(item.fieldId, bagAnswers, openFieldIds) || reviewed.includes(item.fieldId)) {
      return false;
    }
    return true;
  };
  const revisited = revisitedFieldId
    ? fields.find((item) => item.fieldId === revisitedFieldId && visible(item, bag)) ?? null
    : null;
  const active = revisited ?? fields.find((item) => questionStillOpen(item, bag, reviewedOpenFields)) ?? null;
  const field = useMemo(() => (active ? presentProfileField(active, bag) : null), [active, bag]);

  useLayoutEffect(() => {
    setActiveFieldId(active?.fieldId ?? null);
    return () => setActiveFieldId(null);
  }, [active?.fieldId, setActiveFieldId]);

  useLayoutEffect(() => {
    if (field) return;
    const key = `${stageId ?? ""}:${purpose ?? ""}`;
    if (advancedEmptyStage.current === key) return;
    advancedEmptyStage.current = key;
    goNext();
  }, [field, goNext, purpose, stageId]);

  useEffect(() => {
    setSkipped([]);
    setReviewedOpenFields([]);
  }, [purpose, stageId]);

  const storedOnOpen = useRef("");
  storedOnOpen.current = field && !field.options?.length && field.fieldType !== "city" && field.fieldId !== "currentLendingInstitution"
    ? bag[field.fieldId] ?? ""
    : "";

  useEffect(() => {
    saveInFlight.current = false;
    setDraft(storedOnOpen.current);
    setMultiDraft(null);
    setOptionQuery("");
    setCities([]);
  }, [field?.fieldId]);

  useEffect(() => {
    if (!field || field.fieldId !== "currentLendingInstitution") return;
    const query = draft.trim();
    if (query.length < 2) {
      setLenders([]);
      return;
    }
    const handle = window.setTimeout(() => {
      void fetch(`/api/journey/lenders?q=${encodeURIComponent(query)}`)
        .then((response) => (response.ok ? response.json() : { lenders: [] }))
        .then((body: { lenders?: Array<{ id: string; label: string }> }) =>
          setLenders(Array.isArray(body.lenders) ? body.lenders : []),
        )
        .catch(() => setLenders([]));
    }, 250);
    return () => window.clearTimeout(handle);
  }, [draft, field]);

  useEffect(() => {
    if (!field || field.fieldType !== "city") return;
    const query = draft.trim();
    if (query.length < 2) {
      setCities([]);
      return;
    }
    const handle = window.setTimeout(() => {
      void fetch(`/api/journey/cities?q=${encodeURIComponent(query)}`)
        .then((response) => (response.ok ? response.json() : { cities: [] }))
        .then((body: { cities?: CityHit[] }) => setCities(Array.isArray(body.cities) ? body.cities : []))
        .catch(() => setCities([]));
    }, 200);
    return () => window.clearTimeout(handle);
  }, [draft, field]);

  if (!field) return null;

  const unsupported = unsupportedRequiredFieldDiagnostic(field);
  if (unsupported) {
    return (
      <DiscoveryQuestionFrame
        label={field.label}
        helpText={field.helpText}
        message={unsupported.message}
      >
        <p className="text-sm text-muted-foreground">{unsupported.detail}</p>
      </DiscoveryQuestionFrame>
    );
  }

  const slider = field.slider;
  const withinBounds = (value: string) => {
    if (slider) {
      const numeric = Number(value.replace(/,/g, ""));
      return Boolean(value.trim()) && Number.isFinite(numeric) && !sliderValueError(resolveSliderBounds({ ...field, slider }, bag), numeric);
    }
    if (field.fieldId === "companyName") {
      const name = value.trim().replace(/\s+/g, " ");
      return name.length >= 2 && name.length <= 160;
    }
    if (field.fieldId === "delayedEmiCount") {
      const numeric = Number(value.replace(/,/g, ""));
      if (!Number.isInteger(numeric) || numeric < 0) return false;
      if (field.min != null && numeric < field.min) return false;
      if (field.max != null && numeric > field.max) return false;
      return true;
    }
    if (field.min == null && field.max == null) return true;
    const numeric = Number(value.replace(/,/g, ""));
    if (!Number.isInteger(numeric)) return false;
    if (field.min != null && numeric < field.min) return false;
    if (field.max != null && numeric > field.max) return false;
    return true;
  };

  const save = (value: string, displayLabel?: string) => {
    if (saveInFlight.current) return;
    if (!withinBounds(value)) return;
    saveInFlight.current = true;
    const nextBag = clearInapplicablePublishedAnswers(
      journeyConfig?.fields ?? fields,
      clearIncompatibleOccupationAnswer(fields, { ...bag, [field.fieldId]: value }),
    );
    setRevisitedFieldId(null);
    for (const item of fields) {
      const wasFilled = Boolean((bag[item.fieldId] ?? "").trim());
      const stillFilled = Boolean((nextBag[item.fieldId] ?? "").trim());
      if (item.fieldId === field.fieldId) continue;
      if (visible(item, nextBag) && stillFilled) continue;
      if (!wasFilled && !stillFilled) continue;
      if (stillFilled) continue;
      nextBag[item.fieldId] = "";
      setFieldAnswer(item.fieldId, "");
    }
    setFieldAnswer(field.fieldId, value, displayLabel);
    const reviewedNext = reviewedOpenFields.includes(field.fieldId)
      ? reviewedOpenFields
      : [...reviewedOpenFields, field.fieldId];
    setReviewedOpenFields(reviewedNext);
    setDraft("");
    setCities([]);
    nudgeCompass();
    const remaining = fields.some((item) => questionStillOpen(item, nextBag, reviewedNext));
    if (!remaining) goNext();
  };

  const skipOptional = () => {
    if (!field || required(field, bag)) return;
    setRevisitedFieldId(null);
    const nextSkipped = [...skipped, field.fieldId];
    setSkipped(nextSkipped);
    const remaining = fields.some((item) => {
      if (nextSkipped.includes(item.fieldId)) return false;
      return questionStillOpen(item, bag, reviewedOpenFields);
    });
    if (!remaining) goNext();
  };

  const rangeMessage =
    field.fieldId === "companyName"
      ? null
      : field.min != null || field.max != null
        ? `Enter a whole number${field.min != null ? ` from ${field.min}` : ""}${field.max != null ? ` up to ${field.max}` : ""}.`
        : null;
  const draftInvalid = Boolean(draft.trim()) && !withinBounds(draft.trim());
  const count = field.fieldId === "delayedEmiCount";
  const currency = field.fieldType === "currency" && !count;

  if (slider) {
    return (
      <SliderQuestion
        key={field.fieldId}
        field={{ ...field, slider }}
        label={presentedLabel(field, answers)}
        answers={bag}
        required={required(field, bag)}
        onCommit={(value) => save(value)}
        onSkip={skipOptional}
      />
    );
  }

  if (monetaryControl && isGovernedMonetaryField(field.fieldId)) {
    const bounds =
      field.fieldId === "requestedAmountLabel"
        ? resolveRequestedAmountBounds(journeyConfig, {
            min: discoveryCopy.loanAmount.min,
            max: discoveryCopy.loanAmount.max,
          })
        : field.fieldId === "monthlyIncomeLabel"
          ? resolveMonthlyIncomeBounds(journeyConfig, bag.employmentTypeCode, {
              min: discoveryCopy.monthlyIncome.min,
              max: discoveryCopy.monthlyIncome.max,
            })
          : {
              min: field.min ?? (field.fieldId === "propertyValueLabel"
                ? discoveryCopy.propertyValue.min
                : discoveryCopy.annualTurnover.min),
              max: field.max ?? (field.fieldId === "propertyValueLabel"
                ? discoveryCopy.propertyValue.max
                : discoveryCopy.annualTurnover.max),
            };
    const requiredNow = required(field, bag);
    return (
      <GovernedMonetaryQuestion
        key={field.fieldId}
        fieldId={field.fieldId}
        label={field.label}
        helpText={field.helpText}
        min={bounds.min}
        max={bounds.max}
        required={requiredNow}
        onCommit={(exact) => {
          const nextBag = { ...bag, [field.fieldId]: exact };
          for (const item of fields) {
            if (item.visibleWhenField !== field.fieldId) continue;
            if ((item.visibleWhenValues ?? []).includes(exact)) continue;
            nextBag[item.fieldId] = "";
            setFieldAnswer(item.fieldId, "");
          }
          setRevisitedFieldId(null);
          setFieldAnswer(field.fieldId, exact);
          const reviewedNext = reviewedOpenFields.includes(field.fieldId)
            ? reviewedOpenFields
            : [...reviewedOpenFields, field.fieldId];
          setReviewedOpenFields(reviewedNext);
          nudgeCompass();
          const remaining = fields.some((item) => questionStillOpen(item, nextBag, reviewedNext));
          if (!remaining) goNext();
        }}
        onSkip={skipOptional}
      />
    );
  }

  const questionLabel = presentedLabel(field, answers);
  const choices = presentedOptions(field, bag) ?? [];
  const searchableChoices = choices.length >= 10;
  const visibleChoices = searchableChoices && optionQuery.trim()
    ? choices.filter((option) => option.label.toLowerCase().includes(optionQuery.trim().toLowerCase()))
    : choices;

  if (field.selection === "multiple" && choices.length) {
    const selected = new Set(
      (multiDraft ?? (bag[field.fieldId] ?? "").split(",").map((item) => item.trim()).filter(Boolean)),
    );
    const write = (next: Set<string>) => setMultiDraft([...next]);
    return (
      <DiscoveryQuestionFrame
        label={questionLabel}
        helpText={field.helpText}
        action={{
          label: "Continue",
          disabled: required(field, bag) && selected.size === 0,
          onClick: () => save([...selected].join(",")),
        }}
        skip={required(field, bag) ? null : { onClick: skipOptional }}
      >
        <div className="grid gap-3">
          {choices.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected.has(option.value)}
              onClick={() => {
                if (option.exclusive) {
                  write(new Set([option.value]));
                  return;
                }
                const next = new Set(selected);
                for (const choice of choices) {
                  if (choice.exclusive) next.delete(choice.value);
                }
                if (next.has(option.value)) next.delete(option.value);
                else next.add(option.value);
                write(next);
              }}
              className={cn(
                "w-full rounded-2xl border p-4 text-left text-sm font-medium",
                "border-white/[0.08] bg-white/[0.02] hover:border-primary/30",
                selected.has(option.value) && "border-primary/35 bg-primary/[0.08]",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </DiscoveryQuestionFrame>
    );
  }

  if (field.fieldType === "repeatable") {
    return (
      <RepeatableLoansQuestion
        key={field.fieldId}
        label={questionLabel}
        helpText={field.helpText}
        value={bag[field.fieldId] ?? ""}
        repeatableFields={field.children}
        onCommit={(next) => save(next)}
      />
    );
  }

  if (
    journeyConfig?.dtoSource === "local_unpublished_journey" &&
    field.fieldId !== "delayedEmiCount" &&
    field.fieldType === "currency" &&
    field.min != null &&
    field.max != null
  ) {
    return (
      <GovernedMonetaryQuestion
        key={field.fieldId}
        fieldId={field.fieldId}
        label={questionLabel}
        helpText={field.helpText}
        min={field.min}
        max={field.max}
        required={required(field, bag)}
        onCommit={(exact) => save(exact)}
        onSkip={skipOptional}
      />
    );
  }

  return (
    <DiscoveryQuestionFrame
      label={questionLabel}
      helpText={field.helpText}
      message={draftInvalid ? rangeMessage : rangeMessage && !field.options?.length && field.fieldType !== "city" ? rangeMessage : null}
      action={
        field.options?.length || field.fieldType === "city" || field.fieldId === "currentLendingInstitution"
          ? null
          : {
              label: "Continue",
              disabled: !draft.trim() || !withinBounds(draft.trim()),
              onClick: () => save(draft.trim()),
            }
      }
      skip={required(field, bag) ? null : { onClick: skipOptional }}
    >
      {(field.fieldId === "currentLendingInstitution" || field.fieldType === "city") && (bag[field.fieldId] ?? "").trim() && !draft.trim() ? (
        <button
          type="button"
          onClick={() => save(bag[field.fieldId], answers.fieldLabels?.[field.fieldId])}
          className="mb-3 w-full rounded-2xl border border-primary/35 bg-primary/[0.08] p-4 text-left text-sm font-medium"
        >
          {answers.fieldLabels?.[field.fieldId] || bag[field.fieldId]}
        </button>
      ) : null}
      {field.fieldId === "currentLendingInstitution" ? (
        <div className="space-y-3">
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Search lender"
            className={cn(GOVERNED_CONTROL, "px-4")}
            aria-label={field.label}
          />
          {lenders.map((lender) => (
            <button
              key={lender.id}
              type="button"
              onClick={() => save(lender.id, lender.label)}
              className="w-full rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 text-left text-sm font-medium hover:border-primary/30"
            >
              {lender.label}
            </button>
          ))}
        </div>
      ) : choices.length ? (
        <div className="grid gap-3">
          {searchableChoices ? (
            <input
              value={optionQuery}
              onChange={(event) => setOptionQuery(event.target.value)}
              placeholder="Search options"
              className={cn(GOVERNED_CONTROL, "px-4")}
              aria-label={`Search ${questionLabel}`}
            />
          ) : null}
          {visibleChoices.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => save(option.value, option.label)}
              className={cn(
                "w-full rounded-2xl border p-4 text-left text-sm font-medium",
                "border-white/[0.08] bg-white/[0.02] hover:border-primary/30",
                bag[field.fieldId] === option.value && "border-primary/35 bg-primary/[0.08]",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      ) : field.fieldType === "city" ? (
        <div className="space-y-3">
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Search city"
            className={cn(GOVERNED_CONTROL, "px-4")}
            aria-label={field.label}
          />
          {cities.length ? (
            <div className="grid gap-3">
              {cities.map((city) => (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => save(city.id, city.label)}
                  className="w-full rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 text-left text-sm font-medium hover:border-primary/30"
                >
                  {city.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <label className={cn(GOVERNED_CONTROL, "flex items-center px-4")}>
          {currency ? <span className="mr-2 text-muted-foreground">₹</span> : null}
          <input
            value={draft}
            inputMode={count || field.fieldType === "number" ? "numeric" : currency ? "decimal" : "text"}
            onChange={(event) => setDraft(event.target.value)}
            aria-label={field.label}
            className="h-full w-full bg-transparent tabular-nums outline-none"
          />
        </label>
      )}
    </DiscoveryQuestionFrame>
  );
}
