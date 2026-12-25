"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { apiRequest } from "@/lib/api-client";
import { searchAssignableUsers } from "@/lib/assigned-users";
import {
  DIGITAL_LEAD_CHANNELS,
  DIGITAL_LEAD_CHANNEL_LABELS,
  DIGITAL_LEAD_DROP_REASONS,
  DIGITAL_LEAD_ENTRY_POINTS,
  DIGITAL_LEAD_ENTRY_POINT_LABELS,
  DIGITAL_LEAD_STATUSES,
  DIGITAL_LEAD_STATUS_LABELS,
} from "@/constants/digital-lead-workbench";
import type {
  DigitalLeadCounts,
  DigitalLeadDetail,
  DigitalLeadListItem,
  DigitalLeadListResponse,
} from "@/types/digital-lead-workbench";
import type { AssignableUserOption } from "@/types/assigned-users";
import type { EnterpriseActivityEvent } from "@/types/enterprise-activity-registry";
import { cn } from "@/lib/utils";
import { SaarathiAssessmentReport } from "@/components/catalyst-one/digital-lead-workbench/saarathi-assessment-report";

const TABS = ["Overview", "Conversation", "Saarathi Assessment", "Journey Details", "Activity"] as const;
type TabId = (typeof TABS)[number];

function resolveRequestedTab(value: string | null): TabId {
  if (value === "Fitness Check") return "Saarathi Assessment";
  if (value && (TABS as readonly string[]).includes(value)) return value as TabId;
  return "Overview";
}

function statusClass(status: string): string {
  switch (status) {
    case "new":
      return "bg-sky-500/15 text-sky-800 dark:text-sky-200";
    case "in_progress":
      return "bg-indigo-500/15 text-indigo-800 dark:text-indigo-200";
    case "follow_up":
      return "bg-amber-500/15 text-amber-800 dark:text-amber-200";
    case "on_hold":
      return "bg-orange-500/15 text-orange-800 dark:text-orange-200";
    case "converted":
      return "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200";
    case "dropped":
      return "bg-rose-500/15 text-rose-800 dark:text-rose-200";
    default:
      return "bg-muted text-muted-foreground";
  }
}

function dayGroup(iso: string): "Today" | "Yesterday" | "Earlier" {
  const date = new Date(iso);
  const today = new Date();
  const startToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const startYesterday = startToday - 86400000;
  if (date.getTime() >= startToday) return "Today";
  if (date.getTime() >= startYesterday) return "Yesterday";
  return "Earlier";
}

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Not Specified";
  return date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Not Specified";
  return date.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

function customerFacingName(name: string | null | undefined): string {
  const value = name?.trim() ?? "";
  if (!value || /^not specified$/i.test(value) || /^unknown$/i.test(value)) return "Customer";
  return value;
}

function isSaarathiRole(role: string): boolean {
  return /^(saarathi|assistant)$/i.test(role.trim());
}

function isCustomerRole(role: string): boolean {
  return /^customer$/i.test(role.trim());
}

function toIsoDue(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

export function DigitalLeadWorkbench() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const requestedLead = searchParams.get("lead");
  const requestedTab = searchParams.get("tab");
  const rememberLead = useCallback(
    (leadKey: string | null, tabId?: TabId) => {
      const params = new URLSearchParams(searchParams.toString());
      if (leadKey) params.set("lead", leadKey);
      else params.delete("lead");
      if (tabId && tabId !== "Overview") params.set("tab", tabId);
      else params.delete("tab");
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );
  const revealActivity = useCallback(() => {
    setMobileCaseOpen(false);
    let attempts = 0;
    const run = () => {
      const panel = document.getElementById("digital-lead-activity-panel");
      if (!panel && attempts < 16) {
        attempts += 1;
        window.requestAnimationFrame(run);
        return;
      }
      const target = panel ?? intelligenceRef.current;
      if (!target) return;
      target.scrollIntoView({ block: "start", inline: "nearest" });
      const scroller = target.closest("main");
      if (scroller && panel) {
        const scrollerRect = scroller.getBoundingClientRect();
        const panelRect = panel.getBoundingClientRect();
        if (panelRect.top < scrollerRect.top + 8 || panelRect.top > scrollerRect.bottom - 48) {
          scroller.scrollTop += panelRect.top - scrollerRect.top - 8;
        }
      }
    };
    window.requestAnimationFrame(run);
    window.setTimeout(run, 80);
    window.setTimeout(run, 240);
    window.setTimeout(run, 480);
  }, []);
  const [items, setItems] = useState<DigitalLeadListItem[]>([]);
  const [counts, setCounts] = useState<DigitalLeadCounts | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(requestedLead);
  const [detail, setDetail] = useState<DigitalLeadDetail | null>(null);
  const [tab, setTab] = useState<TabId>(
    resolveRequestedTab(requestedTab),
  );
  const [summary, setSummary] = useState("all");
  const [query, setQuery] = useState("");
  const [mobile, setMobile] = useState("");
  const [status, setStatus] = useState("");
  const [entryPoint, setEntryPoint] = useState("");
  const [channel, setChannel] = useState("");
  const [mine, setMine] = useState(false);
  const [unassigned, setUnassigned] = useState(false);
  const [followUps, setFollowUps] = useState(false);
  const [product, setProduct] = useState("");
  const [campaign, setCampaign] = useState("");
  const [assigned, setAssigned] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [team, setTeam] = useState(false);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const listSeq = useRef(0);
  const detailSeq = useRef(0);
  const listInFlight = useRef(false);
  const detailInFlight = useRef(false);
  const actionInFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [users, setUsers] = useState<AssignableUserOption[]>([]);
  const [assignee, setAssignee] = useState("");
  const [note, setNote] = useState("");
  const [followUpDue, setFollowUpDue] = useState("");
  const [followUpNote, setFollowUpNote] = useState("");
  const [dropOpen, setDropOpen] = useState(false);
  const [dropReason, setDropReason] = useState("");
  const [dropRemarks, setDropRemarks] = useState("");
  const [convertOpen, setConvertOpen] = useState(false);
  const [activity, setActivity] = useState<EnterpriseActivityEvent[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [caseActionsOpen, setCaseActionsOpen] = useState(true);
  const [mobileCaseOpen, setMobileCaseOpen] = useState(false);
  const intelligenceRef = useRef<HTMLElement | null>(null);
  const revealedActivityFor = useRef<string | null>(null);
  const noteDirty = Boolean(note.trim() || followUpNote.trim() || dropRemarks.trim());

  const loadList = useCallback(async () => {
    const params = new URLSearchParams();
    if (summary !== "all") params.set("summary", summary);
    if (query.trim()) params.set("q", query.trim());
    if (mobile.trim()) params.set("mobile", mobile.trim());
    if (status) params.set("status", status);
    if (entryPoint) params.set("entryPoint", entryPoint);
    if (channel) params.set("channel", channel);
    if (mine) params.set("mine", "1");
    if (unassigned) params.set("unassigned", "1");
    if (followUps) params.set("followUps", "1");
    if (product.trim()) params.set("product", product.trim());
    if (campaign.trim()) params.set("campaign", campaign.trim());
    if (assigned) params.set("assigned", assigned);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (team) params.set("team", "1");
    const seq = ++listSeq.current;
    listInFlight.current = true;
    try {
      const response = await apiRequest<DigitalLeadListResponse>({
        url: `/api/digital-lead-workbench?${params.toString()}`,
        method: "GET",
        timeout: 180000,
      });
      if (seq !== listSeq.current) return;
      if (!response.success || !response.data) throw new Error(response.error?.message || "Unable to load digital leads.");
      setError(null);
      setItems(response.data.items);
      setCounts(response.data.counts);
      setSelectedKey((current) => {
        const keys = new Set((response.data?.items ?? []).map((row) => row.leadKey));
        if (current) return current;
        if (requestedLead) return requestedLead;
        return response.data?.items[0]?.leadKey ?? (keys.size ? [...keys][0] : null);
      });
    } finally {
      if (seq === listSeq.current) listInFlight.current = false;
    }
  }, [summary, query, mobile, status, entryPoint, channel, mine, unassigned, followUps, product, campaign, assigned, from, to, team, requestedLead]);

  const loadDetail = useCallback(async (leadKey: string) => {
    const seq = ++detailSeq.current;
    detailInFlight.current = true;
    setDetailLoading(true);
    try {
      const response = await apiRequest<DigitalLeadDetail>({
        url: `/api/digital-lead-workbench/${encodeURIComponent(leadKey)}`,
        method: "GET",
        timeout: 180000,
      });
      if (seq !== detailSeq.current) return;
      if (!response.success || !response.data) throw new Error(response.error?.message || "Unable to load this lead.");
      setError(null);
      setDetail(response.data);
      setActivity(response.data.activity ?? []);
    } finally {
      if (seq === detailSeq.current) {
        detailInFlight.current = false;
        setDetailLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void loadList()
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [loadList]);

  useEffect(() => {
    if (!selectedKey) {
      setDetail(null);
      return;
    }
    setDetail(null);
    setActivity([]);
    void loadDetail(selectedKey).catch((err: Error) => setError(err.message));
  }, [selectedKey, loadDetail]);

  useEffect(() => {
    if (!selectedKey) return;
    if (searchParams.get("lead") === selectedKey) return;
    rememberLead(selectedKey);
  }, [selectedKey, rememberLead, searchParams]);

  useEffect(() => {
    if (tab !== "Activity") {
      revealedActivityFor.current = null;
      return;
    }
    if (!detail || detailLoading) return;
    if (!window.matchMedia("(max-width: 1023px)").matches) return;
    const token = `${detail.leadKey}:Activity:${activity[0]?.id ?? "none"}`;
    if (revealedActivityFor.current === token) return;
    revealedActivityFor.current = token;
    revealActivity();
  }, [tab, detail, detailLoading, revealActivity, activity]);

  useEffect(() => {
    void searchAssignableUsers("", { authorised: true }).then(setUsers).catch(() => setUsers([]));
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (noteDirty || dropOpen || convertOpen) return;
      if (listInFlight.current || detailInFlight.current || actionInFlight.current) return;
      void loadList().catch(() => undefined);
      if (selectedKey) void loadDetail(selectedKey).catch(() => undefined);
    }, 20000);
    return () => window.clearInterval(timer);
  }, [noteDirty, dropOpen, convertOpen, loadList, loadDetail, selectedKey]);

  const grouped = useMemo(() => {
    const groups: Record<string, DigitalLeadListItem[]> = { Today: [], Yesterday: [], Earlier: [] };
    for (const item of items) groups[dayGroup(item.receivedAt)].push(item);
    return groups;
  }, [items]);

  async function act(action: string, extra?: Record<string, unknown>, successMessage?: string) {
    if (!selectedKey || actionInFlight.current) return false;
    actionInFlight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await apiRequest<DigitalLeadDetail>({
        url: `/api/digital-lead-workbench/${encodeURIComponent(selectedKey)}`,
        method: "POST",
        data: { action, ...extra },
        timeout: 180000,
      });
      if (!response.success || !response.data) throw new Error(response.error?.message || "Unable to update this lead.");
      setDetail(response.data);
      setActivity(response.data.activity ?? []);
      if (response.data.leadKey !== selectedKey) {
        setSelectedKey(response.data.leadKey);
        rememberLead(response.data.leadKey);
      }
      setNote("");
      setFollowUpNote("");
      setNotice(successMessage ?? "Lead updated.");
      if (action === "activity" || action === "note" || action === "follow_up") {
        setTab("Activity");
        rememberLead(response.data.leadKey, "Activity");
        revealActivity();
      }
      void loadList().catch((err: Error) => setError(err.message));
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update this lead.");
      return false;
    } finally {
      actionInFlight.current = false;
      setBusy(false);
    }
  }

  const dropReady = Boolean(dropReason && dropRemarks.trim());
  const advancedFilters = [
    status ? `Status: ${DIGITAL_LEAD_STATUS_LABELS[status as keyof typeof DIGITAL_LEAD_STATUS_LABELS] ?? status}` : null,
    entryPoint ? `Entry: ${DIGITAL_LEAD_ENTRY_POINT_LABELS[entryPoint as keyof typeof DIGITAL_LEAD_ENTRY_POINT_LABELS] ?? entryPoint}` : null,
    channel ? `Channel: ${DIGITAL_LEAD_CHANNEL_LABELS[channel as keyof typeof DIGITAL_LEAD_CHANNEL_LABELS] ?? channel}` : null,
    followUps ? "Pending / overdue follow-ups" : null,
    product.trim() ? `Product: ${product.trim()}` : null,
    campaign.trim() ? `Campaign: ${campaign.trim()}` : null,
    from ? `From ${from}` : null,
    to ? `To ${to}` : null,
    team ? "My Team Leads" : null,
  ].filter((value): value is string => Boolean(value));
  const frequentFiltersActive = Boolean(query.trim() || mobile.trim() || mine || unassigned || assigned);
  const clearAdvancedFilters = () => {
    setStatus("");
    setEntryPoint("");
    setChannel("");
    setFollowUps(false);
    setProduct("");
    setCampaign("");
    setFrom("");
    setTo("");
    setTeam(false);
  };
  const clearAllFilters = () => {
    setQuery("");
    setMobile("");
    setMine(false);
    setUnassigned(false);
    setAssigned("");
    clearAdvancedFilters();
  };

  const caseActions = !detail ? (
    <p className="text-sm text-muted-foreground">{detailLoading || selectedKey ? "Loading case actions…" : "Select a lead to work it."}</p>
  ) : (
    <div className="space-y-2">
      {detail.opportunityHref ? (
        <Link href={detail.opportunityHref} className="inline-flex h-8 items-center rounded-md bg-primary px-2 text-xs text-primary-foreground">
          Open Opportunity
        </Link>
      ) : null}
      {detail.pendingFollowUp ? (
        <p className={cn("text-[11px]", detail.pendingFollowUp.overdue ? "font-medium text-amber-700 dark:text-amber-300" : "text-muted-foreground")}>
          {detail.pendingFollowUp.overdue ? "Overdue follow-up" : "Pending follow-up"}
          {detail.pendingFollowUp.dueOn ? ` · ${formatWhen(detail.pendingFollowUp.dueOn)}` : ""}
        </p>
      ) : null}
      <div className="space-y-1">
        <label className="text-xs text-muted-foreground">Assign Team Member</label>
        <select value={assignee} onChange={(e) => setAssignee(e.target.value)} className="h-8 w-full rounded-md border px-2 text-xs">
          <option value="">Select Team Member</option>
          {users.map((user) => <option key={user.id} value={user.id}>{user.fullName}</option>)}
        </select>
        <button
          type="button"
          disabled={!assignee || busy}
          onClick={() => void act("assign", { assignedUserId: assignee }, "Team member assigned.")}
          className="h-8 rounded-md border px-2 text-xs"
        >
          {detail.assignedUserId ? "Reassign Team Member" : "Assign Team Member"}
        </button>
      </div>
      <div className="space-y-1">
        <label className="block space-y-1 text-xs text-muted-foreground">
          Record activity / discussion notes
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Write the activity or discussion note"
            className="min-h-16 w-full rounded-md border p-2 text-sm text-foreground"
          />
        </label>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={busy || !note.trim()}
            onClick={() => void act("activity", { remarks: note }, "Activity recorded.")}
            className="h-8 rounded-md border px-2 text-xs"
          >
            Record activity
          </button>
          <button
            type="button"
            disabled={busy || !note.trim()}
            onClick={() => void act("note", { remarks: note }, "Notes recorded.")}
            className="h-8 rounded-md border px-2 text-xs"
          >
            Record notes
          </button>
        </div>
      </div>
      <div className="space-y-1">
        <label className="text-xs text-muted-foreground">Schedule follow-up</label>
        <input type="datetime-local" value={followUpDue} onChange={(e) => setFollowUpDue(e.target.value)} className="box-border h-8 w-full min-w-0 max-w-full rounded-md border px-2 text-xs" />
        <textarea
          value={followUpNote}
          onChange={(e) => setFollowUpNote(e.target.value)}
          placeholder="Follow-up remarks"
          aria-label="Follow-up remarks"
          className="min-h-12 w-full rounded-md border p-2 text-sm"
        />
        <button
          type="button"
          disabled={busy || !followUpDue || !followUpNote.trim()}
          onClick={() => void act("follow_up", { dueOn: toIsoDue(followUpDue), remarks: followUpNote }, "Follow-up scheduled.")}
          className="h-8 rounded-md border px-2 text-xs"
        >
          {detail.pendingFollowUp ? "Reschedule follow-up" : "Schedule follow-up"}
        </button>
      </div>
      {detail.status !== "converted" && detail.status !== "dropped" ? (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" disabled={busy} onClick={() => void act("status", { status: "in_progress" }, "Lead marked In Progress.")} className="h-8 rounded-md border px-2 text-xs">In Progress</button>
          <button type="button" disabled={busy} onClick={() => void act("status", { status: "on_hold", holdReason: "Temporarily postponed" }, "Lead placed on hold.")} className="h-8 rounded-md border px-2 text-xs">Place on hold</button>
          <button type="button" disabled={busy} onClick={() => setDropOpen(true)} className="h-8 rounded-md border px-2 text-xs">Drop lead</button>
          <button type="button" disabled={busy} onClick={() => setConvertOpen(true)} className="h-8 rounded-md bg-primary px-2 text-xs text-primary-foreground">Create Opportunity</button>
        </div>
      ) : null}
      {detail.status === "on_hold" || detail.status === "dropped" ? (
        <button type="button" disabled={busy} onClick={() => void act("reactivate", undefined, "Lead reactivated.")} className="h-8 rounded-md border px-2 text-xs">Reactivate</button>
      ) : null}
    </div>
  );

  return (
    <div className="flex min-w-0 flex-col gap-1.5 overflow-x-hidden p-2 md:p-2.5 lg:h-[calc(100dvh-4.5rem)] lg:min-h-0">
      <header className="flex shrink-0 flex-wrap items-baseline gap-x-2 gap-y-0">
        <h1 className="text-base font-semibold tracking-tight">Digital Lead Workbench</h1>
        <p className="text-[11px] text-muted-foreground">Acquire · Engage · Convert</p>
      </header>

      <div className="flex shrink-0 gap-1 overflow-x-auto lg:flex-wrap lg:overflow-visible">
        {[
          ["all", "All Digital Leads", counts?.all],
          ["saarathi", "Saarathi", counts?.saarathi],
          ["compass", "COMPASS Direct", counts?.compassDirect],
          ["campaign", "Campaign Leads", counts?.campaign],
          ["other", "Other Digital Enquiries", counts?.other],
        ].map(([id, label, value]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSummary(String(id))}
            className={cn(
              "shrink-0 rounded-full border px-2 py-0.5 text-[11px]",
              summary === id ? "border-primary bg-primary text-primary-foreground" : "bg-background",
            )}
          >
            {label} · {value ?? "—"}
          </button>
        ))}
        {DIGITAL_LEAD_STATUSES.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setSummary(id)}
            className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[11px]", summary === id ? "border-primary bg-primary text-primary-foreground" : "bg-background")}
          >
            {DIGITAL_LEAD_STATUS_LABELS[id]} · {counts ? counts[id === "in_progress" ? "inProgress" : id === "follow_up" ? "followUp" : id === "on_hold" ? "onHold" : id] : "—"}
          </button>
        ))}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Customer name" className="h-8 min-w-[8rem] flex-1 rounded-md border px-2 text-xs sm:max-w-[12rem]" />
        <input value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="Authorised mobile search" className="h-8 min-w-[8rem] flex-1 rounded-md border px-2 text-xs sm:max-w-[12rem]" />
        <select value={assigned} onChange={(e) => setAssigned(e.target.value)} className="h-8 min-w-[10rem] rounded-md border px-2 text-xs">
          <option value="">Assigned Team Member</option>
          {users.map((user) => <option key={user.id} value={user.id}>{user.fullName}</option>)}
        </select>
        <label className="flex items-center gap-1.5 text-[11px]"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> My Assigned Leads</label>
        <label className="flex items-center gap-1.5 text-[11px]"><input type="checkbox" checked={unassigned} onChange={(e) => setUnassigned(e.target.checked)} /> Unassigned leads</label>
        <button
          type="button"
          className="h-8 rounded-md border px-2 text-xs"
          onClick={() => setFiltersOpen((open) => !open)}
          aria-expanded={filtersOpen}
        >
          {filtersOpen ? "Hide filters" : "Show filters"}
          {advancedFilters.length ? ` · ${advancedFilters.length}` : ""}
        </button>
        {frequentFiltersActive || advancedFilters.length ? (
          <button type="button" className="h-8 rounded-md border px-2 text-xs" onClick={clearAllFilters}>
            Clear filters
          </button>
        ) : null}
        <button
          type="button"
          className="h-8 rounded-md border px-2 text-xs lg:hidden"
          onClick={() => setMobileCaseOpen(true)}
        >
          Case Actions
        </button>
      </div>
      {advancedFilters.length ? (
        <div className="flex shrink-0 flex-wrap gap-1">
          {advancedFilters.map((label) => (
            <span key={label} className="rounded-full border bg-muted/50 px-2 py-0.5 text-[11px] text-foreground">{label}</span>
          ))}
        </div>
      ) : null}
      <div className={cn("grid shrink-0 gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6", filtersOpen ? "grid" : "hidden")}>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-8 min-w-0 rounded-md border px-2 text-xs">
          <option value="">Lead status</option>
          {DIGITAL_LEAD_STATUSES.map((id) => (
            <option key={id} value={id}>{DIGITAL_LEAD_STATUS_LABELS[id]}</option>
          ))}
        </select>
        <select value={entryPoint} onChange={(e) => setEntryPoint(e.target.value)} className="h-8 min-w-0 rounded-md border px-2 text-xs">
          <option value="">Customer entry point</option>
          {DIGITAL_LEAD_ENTRY_POINTS.map((id) => (
            <option key={id} value={id}>{DIGITAL_LEAD_ENTRY_POINT_LABELS[id]}</option>
          ))}
        </select>
        <select value={channel} onChange={(e) => setChannel(e.target.value)} className="h-8 min-w-0 rounded-md border px-2 text-xs">
          <option value="">Acquisition channel</option>
          {DIGITAL_LEAD_CHANNELS.map((id) => (
            <option key={id} value={id}>{DIGITAL_LEAD_CHANNEL_LABELS[id]}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={followUps} onChange={(e) => setFollowUps(e.target.checked)} /> Pending / overdue follow-ups</label>
        <input value={product} onChange={(e) => setProduct(e.target.value)} placeholder="Product" className="h-8 min-w-0 rounded-md border px-2 text-xs" />
        <input value={campaign} onChange={(e) => setCampaign(e.target.value)} placeholder="Campaign" className="h-8 min-w-0 rounded-md border px-2 text-xs" />
        <label className="flex min-w-0 items-center gap-2 text-xs">From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-8 min-w-0 flex-1 rounded-md border px-2 text-xs" /></label>
        <label className="flex min-w-0 items-center gap-2 text-xs">To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-8 min-w-0 flex-1 rounded-md border px-2 text-xs" /></label>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={team} onChange={(e) => setTeam(e.target.checked)} /> My Team Leads</label>
      </div>

      {error ? (
        <div className="flex items-center gap-2">
          <p className="text-sm text-destructive">{error}</p>
          <button
            type="button"
            className="h-8 rounded-md border px-2 text-xs"
            onClick={() => {
              setLoading(true);
              void loadList()
                .catch((err: Error) => setError(err.message))
                .finally(() => setLoading(false));
            }}
          >
            Retry
          </button>
        </div>
      ) : null}
      {notice ? <p className="text-sm text-emerald-700 dark:text-emerald-300">{notice}</p> : null}

      <div
        className={cn(
          "grid min-w-0 gap-2 lg:min-h-0 lg:flex-1",
          caseActionsOpen
            ? "lg:grid-cols-[minmax(0,25%)_minmax(0,55%)_minmax(0,20%)]"
            : "lg:grid-cols-[minmax(0,25%)_minmax(0,1fr)_2.25rem]",
        )}
      >
        <section className="min-w-0 rounded-lg border bg-card lg:min-h-0 lg:overflow-y-auto">
          <div className="sticky top-0 border-b bg-card px-2.5 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Incoming Leads</div>
          {loading ? <p className="p-3 text-sm text-muted-foreground">Loading incoming leads…</p> : null}
          {!loading && !error && items.length === 0 ? <p className="p-3 text-sm text-muted-foreground">No digital leads match the current filters.</p> : null}
          {(["Today", "Yesterday", "Earlier"] as const).map((group) =>
            grouped[group].length ? (
              <div key={group}>
                <p className="px-2.5 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{group}</p>
                {grouped[group].map((item) => (
                  <button
                    key={item.leadKey}
                    type="button"
                    onClick={() => {
                      setSelectedKey(item.leadKey);
                      rememberLead(item.leadKey);
                      setTab("Overview");
                      if (window.matchMedia("(max-width: 1023px)").matches) {
                        window.requestAnimationFrame(() => {
                          intelligenceRef.current?.scrollIntoView({ block: "start" });
                        });
                      }
                    }}
                    className={cn(
                      "w-full border-b px-2.5 py-1.5 text-left transition-colors hover:bg-muted/50",
                      selectedKey === item.leadKey && "bg-primary/10",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate text-sm font-medium">{item.customerName}</p>
                      <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-semibold", statusClass(item.status))}>{item.statusLabel}</span>
                    </div>
                    <p className="truncate text-[11px] text-muted-foreground">{formatWhen(item.receivedAt)}</p>
                    <p className="truncate text-[11px]">{item.productLabel}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{item.entryPointLabel}</p>
                    <p className="break-words text-[11px] text-muted-foreground">{item.acquisitionChannelLabel}</p>
                    <p className="break-words text-[11px] text-muted-foreground">{item.assignedLabel}</p>
                    {item.priorityLabel ? <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">{item.priorityLabel}</p> : null}
                  </button>
                ))}
              </div>
            ) : null,
          )}
        </section>

        <section ref={intelligenceRef} className="min-w-0 rounded-lg border bg-card p-2.5 lg:min-h-0 lg:overflow-y-auto">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Customer Intelligence</div>
            <button
              type="button"
              className="hidden h-7 rounded-md border px-2 text-[11px] lg:inline-flex"
              onClick={() => setCaseActionsOpen((open) => !open)}
            >
              {caseActionsOpen ? "Collapse Case Actions" : "Open Case Actions"}
            </button>
          </div>
          {!detail ? <p className="text-sm text-muted-foreground">{detailLoading || selectedKey ? "Loading customer intelligence…" : "Select a lead to load customer intelligence."}</p> : (
            <div className="space-y-2.5">
              <div>
                <h2 className="text-lg font-semibold">{detail.customerName}</h2>
                <p className="text-xs text-muted-foreground">{formatWhen(detail.receivedAt)} · {detail.statusLabel}</p>
              </div>
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                <div><dt className="text-xs text-muted-foreground">Digital entry point</dt><dd>{detail.entryPointLabel}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Acquisition channel</dt><dd>{detail.acquisitionChannelLabel}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Product requirement</dt><dd>{detail.productLabel}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Loan amount</dt><dd>{detail.loanAmount == null ? "Not Specified" : detail.loanAmount}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Customer objective</dt><dd>{detail.objective ?? "Not Specified"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Employment type</dt><dd>{detail.employmentType ?? "Not Specified"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Campaign</dt><dd>{detail.campaignLabel ?? detail.campaignId ?? "Unknown / unattributed"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Opportunity</dt><dd>{detail.opportunityNumber ?? "Not linked"}</dd></div>
              </dl>
              {detail.customer360Href ? <Link href={detail.customer360Href} className="text-sm text-primary underline-offset-4 hover:underline">Open Customer 360</Link> : null}
              <div className="sticky top-0 z-10 -mx-2.5 flex flex-wrap gap-1 bg-card px-2.5 py-1">
                {TABS.map((id) => (
                  <button key={id} type="button" onClick={() => { setTab(id); if (selectedKey) rememberLead(selectedKey, id); }} className={cn("rounded-md border px-2 py-1 text-xs", tab === id && "bg-primary text-primary-foreground")}>{id}</button>
                ))}
              </div>
              {tab === "Overview" ? (
                <div className="space-y-2 text-sm">
                  <p>Assignment: {detail.assignedLabel}</p>
                  <p>Mobile: {detail.mobile ?? "Not Specified"}</p>
                  {detail.status === "converted" ? <p>This digital arrival is already linked to an Opportunity. Continue operational work there.</p> : null}
                  {detail.dropReason ? <p>Dropped: {detail.dropReason}. {detail.dropRemarks}</p> : null}
                </div>
              ) : null}
              {tab === "Conversation" ? (
                detail.hasSaarathiConversation ? (
                  <div className="space-y-2 pr-1" role="log" aria-label="Saarathi conversation">
                    {detail.conversation.map((row) => {
                      const saarathi = isSaarathiRole(row.role);
                      const customer = isCustomerRole(row.role);
                      const sender = saarathi ? "Saarathi" : customer ? customerFacingName(detail.customerName) : row.role;
                      return (
                        <div
                          key={row.id}
                          className={cn("flex", customer ? "justify-end" : "justify-start")}
                        >
                          <div
                            className={cn(
                              "max-w-[85%] rounded-2xl px-2.5 py-1.5 text-sm",
                              saarathi && "rounded-tl-sm bg-emerald-500/15 text-foreground",
                              customer && "rounded-tr-sm bg-sky-500/15 text-foreground",
                              !saarathi && !customer && "bg-muted/50 text-foreground",
                            )}
                          >
                            <div className="mb-0.5 flex items-baseline justify-between gap-3">
                              <p
                                className={cn(
                                  "text-[11px] font-semibold",
                                  saarathi && "text-emerald-700 dark:text-emerald-300",
                                  customer && "text-sky-700 dark:text-sky-300",
                                  !saarathi && !customer && "text-muted-foreground",
                                )}
                              >
                                {sender}
                              </p>
                              <p className="text-[10px] text-muted-foreground">{formatClock(row.createdAt)}</p>
                            </div>
                            <p className="whitespace-pre-wrap break-words">{row.body}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">This customer did not converse with Saarathi. No Saarathi conversation is shown.</p>
                )
              ) : null}
              {tab === "Saarathi Assessment" ? (
                <SaarathiAssessmentReport
                  report={detail.fitnessReport}
                  profile={detail.assessmentProfile}
                  fallbackObjective={detail.objective}
                  fallbackEmployment={detail.employmentType}
                  converted={detail.status === "converted"}
                />
              ) : null}
              {tab === "Journey Details" ? (
                detail.hasCompassJourney ? (
                  <div className="space-y-2 text-sm">
                    <p>Journey progress: {detail.journeyProgress ?? "Not Specified"}</p>
                    {detail.journeyAnswers ? (
                      <dl className="space-y-1">
                        {Object.entries(detail.journeyAnswers).map(([key, value]) => (
                          <div key={key}><dt className="text-xs text-muted-foreground">{key}</dt><dd>{value == null || value === "" ? "Not Specified" : String(value)}</dd></div>
                        ))}
                      </dl>
                    ) : <p className="text-muted-foreground">Journey responses have not been submitted yet.</p>}
                    {detail.recommendations ? <p>CHANAKYA recommendations are available on the Opportunity.</p> : <p className="text-muted-foreground">No CHANAKYA recommendations are stored on this enquiry yet.</p>}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No COMPASS product journey is linked to this lead.</p>
                )
              ) : null}
              {tab === "Activity" ? (
                activity.length ? (
                  <div id="digital-lead-activity-panel" className="space-y-2">
                    {activity.map((row) => (
                      <div key={row.id} className="rounded-md border p-2 text-sm">
                        <p className="font-medium">{row.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {row.actorName?.trim() || "Team member"} · {formatWhen(row.occurredAt)}
                        </p>
                        <p>{row.summary}</p>
                      </div>
                    ))}
                  </div>
                ) : <p id="digital-lead-activity-panel" className="text-sm text-muted-foreground">No activity has been recorded yet.</p>
              ) : null}
            </div>
          )}
        </section>

        <section className="hidden min-w-0 rounded-lg border bg-card lg:block lg:min-h-0 lg:overflow-y-auto">
          {caseActionsOpen ? (
            <div className="p-2.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Case Actions</div>
                <button type="button" className="h-7 rounded-md border px-2 text-[11px]" onClick={() => setCaseActionsOpen(false)}>
                  Collapse
                </button>
              </div>
              {caseActions}
            </div>
          ) : (
            <button
              type="button"
              className="flex h-full w-full items-center justify-center px-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"
              onClick={() => setCaseActionsOpen(true)}
              aria-label="Open Case Actions"
            >
              <span className="[writing-mode:vertical-rl] rotate-180">Case Actions</span>
            </button>
          )}
        </section>
      </div>

      {mobileCaseOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" className="absolute inset-0 bg-black/50" aria-label="Close Case Actions" onClick={() => setMobileCaseOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-x-hidden overflow-y-auto rounded-t-xl border bg-background p-3 shadow-xl">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Case Actions</h2>
              <button type="button" className="h-8 rounded-md border px-2 text-xs" onClick={() => setMobileCaseOpen(false)}>Close</button>
            </div>
            {caseActions}
          </div>
        </div>
      ) : null}

      {dropOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-lg border bg-background p-4 shadow-xl">
            <h2 className="text-base font-semibold">Drop Lead</h2>
            <label className="mt-3 block text-xs text-muted-foreground">Reason for dropping</label>
            <select value={dropReason} onChange={(e) => setDropReason(e.target.value)} className="mt-1 h-9 w-full rounded-md border px-2 text-sm">
              <option value="">Select a reason</option>
              {DIGITAL_LEAD_DROP_REASONS.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}
            </select>
            <label className="mt-3 block text-xs text-muted-foreground">Detailed remarks</label>
            <textarea value={dropRemarks} onChange={(e) => setDropRemarks(e.target.value)} className="mt-1 min-h-32 w-full rounded-md border p-2 text-sm" />
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setDropOpen(false)} className="h-9 rounded-md border px-3 text-sm">Cancel</button>
              <button
                type="button"
                disabled={!dropReady || busy}
                onClick={() => {
                  void act("drop", { reason: dropReason, remarks: dropRemarks }, "Lead dropped.").then((ok) => {
                    if (!ok) return;
                    setDropOpen(false);
                    setDropReason("");
                    setDropRemarks("");
                  });
                }}
                className="h-9 rounded-md bg-primary px-3 text-sm text-primary-foreground disabled:opacity-50"
              >
                Confirm Drop
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {convertOpen && detail ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-lg border bg-background p-4 shadow-xl">
            <h2 className="text-base font-semibold">Create Opportunity</h2>
            <p className="mt-2 text-sm text-muted-foreground">
                Confirm creation for {detail.customerName}. Available enquiry information will be preserved. Product and amount stay on the existing Opportunity workflow if they were not captured.
            </p>
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setConvertOpen(false)} className="h-9 rounded-md border px-3 text-sm">Cancel</button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  void act("convert", { confirm: true }, "Opportunity created.").then((ok) => {
                    if (ok) setConvertOpen(false);
                  });
                }}
                className="h-9 rounded-md bg-primary px-3 text-sm text-primary-foreground"
              >
                Confirm Opportunity creation
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
