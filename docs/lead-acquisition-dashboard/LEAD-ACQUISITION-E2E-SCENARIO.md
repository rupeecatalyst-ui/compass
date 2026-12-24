## E2E Business Scenario Pack — User Home Lead Acquisition Dashboard

### Scenario ID

`LEAD-ACQ-DASH-E2E-001`

### Business objective

User Home shows Digital and Offline lead totals for the selected period from positively identified acquisition sources. Each card opens a drawer whose records match that total, classification, organisation, permission, and original acquisition date.

### Canonical business path

```text
Login → User Home Dashboard → Date/Week/Month/Custom filter → Digital or Offline card → drawer records → Open Opportunity / Open Lead
```

### Preconditions

| Item | Value |
|------|--------|
| Environment URL | Isolated `http://127.0.0.1:3000` |
| Auth | Isolated certification identities; frozen production admin unchanged |
| Database | Isolated `c1_journey_cert` on `127.0.0.1:51081` |
| Fixtures | Synthetic isolated lead-acquisition fixtures, including walk-in, referral, unknown, unattributed, converted digital, distinct dates, and a foreign organisation record |
| Hostinger | Not used — no deploy authorised |

### Steps (live application)

1. Open User Home Dashboard.
2. Confirm the large Digital Leads live-feed is absent.
3. Confirm Date / Week / Month / Custom filter defaults to today.
4. Confirm Digital Leads and Offline Leads cards show counts, including a non-zero Offline total.
5. Open the Digital Leads drawer and confirm record count equals the card.
6. Confirm the converted digital fixture appears in Digital and not Offline.
7. Open the Offline Leads drawer and confirm record count equals the card, including a referral-originated lead.
8. Confirm unknown and unattributed sources appear in neither drawer.
9. Open a drawer action to the existing lead or opportunity workspace.
10. Switch Date (selected 22 Dec), Week, Month, and Custom (15 Nov) and confirm counts refresh from original acquisition dates.
11. Confirm Viewer cannot receive Digital totals and cannot open Digital Lead Workbench.
12. Confirm a foreign organisation walk-in fixture is absent.
13. Repeat drawer open/close on a 390px mobile viewport.

### Expected business outcomes

- Digital totals reuse Digital Lead Workbench composition.
- Offline totals use Opportunity Registry records with authoritative offline source codes.
- Unknown or unattributed sources are not classified as offline.
- Drawer rows equal card totals for the same filter.
- Original acquisition source, original acquisition date, status, amount, and assignment remain visible.
- Digital Lead Workbench remains available.

### Related domains (re-run triggers)

- Digital Lead Workbench composition, attribution, or role gate
- Opportunity Registry source codes, visibility, or lifecycle labels
- User Home Dashboard layout

### Last run

24 Dec 2026 · Isolated `http://127.0.0.1:3000` · Pass · BAT 74/74 · Date Digital 48 / Offline 3 · Week 71 / 4 · Month 71 / 5 · Custom 15 Nov Offline 1
