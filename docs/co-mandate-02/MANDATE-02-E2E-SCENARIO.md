# E2E Business Scenario Pack — Mandate 02 SARATHI

### Scenario ID

`MANDATE-02-E2E-001`

### Business objective

A customer can complete a governed Loan Fitness Check on COMPASS, receive a domain-safe Saarathi conversation, and continue only through published launch journeys.

### Canonical business path

```text
COMPASS /quick-compare → structured qualification → preliminary report → published journey handoff
```

### Preconditions

| Item | Value |
|------|--------|
| Environment URL | http://127.0.0.1:3001/quick-compare |
| Auth | Public customer session |
| Database | Isolated `c1_journey_cert` only |
| Live AI | Test-double unless an isolated OpenAI credential is configured |
| Resume OTP | Isolated test transport only; production SMS remains off |

### Mandatory Founder refinements (22 December) — BAT acceptance criteria

Each item is mandatory for Home Loan, Home Loan Balance Transfer, Personal Loan, Loan Against Property, and Unsecured Business Loan. None is deferred.

1. Approved mobile design: compact active question, turquoise single-tap answer buttons.
2. Gold-bordered Ask Me section with a generously sized messaging field, minimum 52–56 px, docked and always accessible. Isolated BAT requires at least 72 px.
3. Full-height WhatsApp-style workspace, automatic scroll to the latest turn, keyboard-safe input, no overall page scroll.
4. Business intelligence, recommendations, qualification and product information come from governed Catalyst One data and services.
5. Authorised conversation memory: relevant follow-ups, no repeated answered questions, secure OTP resume of an incomplete assessment.
6. Typing indicator shows **Typing** with three larger sequentially blinking dots until the response arrives.
7. Assessment report is compact and expandable, not a long scroll-heavy page.

### Steps (live application)

1. Open Loan Fitness Check at 320, 360, 390 and 430 CSS widths.
2. Confirm the approved design, Ask Me field height, Typing indicator, and no overall page scroll.
3. Answer “I am salaried” after the employment question appears and confirm the next question is the name, not a repeated employment question.
4. Complete each of the five launch-product paths and confirm a compact expandable report, governed recommendation or clarification, and published handoff.
5. Resume an incomplete assessment with mobile OTP; confirm a wrong OTP is rejected and a verified resume rotates the public token.
6. Ask an unrelated cricket question and confirm the exact customer-facing refusal.
7. Ask a greeting and confirm the conversation continues.
8. Confirm desktop Loan Fitness Check still shows COMPASS / Saarathi branding and the same governed flow.
9. On a fresh session, ask cricket, cooking, and `what?` before any loan consultation and confirm the exact customer refusal.
10. After the employment question appears, ask `What is a home loan?`, confirm the financing answer, then confirm the employment question is asked again and a salaried answer continues to the name question.
11. Confirm employee C1 Saarathi still returns `I'm not trained for this subject.` for first-turn unrelated queries.

### Expected business outcomes

- Composer, send, options, Ask Me and primary actions stay accessible on mobile.
- Unrelated queries do not continue as lending advice.
- Recommendations and rates come only from published programmes.
- Test-double and live AI are identified separately.

### Related domains (re-run triggers)

- Quick Compare service, domain gate, recommendation ranking, journey publication, COMPASS conversation layout, OTP resume.

### Last run

2026-12-24 · Isolated COMPASS `http://127.0.0.1:3001` · **Pass** for test-double paths, including closure evidence.

Evidence:

- QC API BAT on isolated development runtime: 19/19 Pass, `liveOpenAi=false`, first-turn bypass closed, interrupt/resume Pass, five launch-product governed recommendations, memory skip, wrong-OTP rejection, OTP resume with token rotation.
- Standalone production candidate: conversation, first-turn, interrupt, recommendations and handoff Pass. OTP resume fail-closed because isolated test transport is disabled when `NODE_ENV=production`.
- Refinement UI BAT: 320 / 360 / 390 / 430 Pass; five launch-product compact reports Pass; Personal Loan `/apply/personal-loan` handoff Pass; desktop 1280 branding Pass.
- Employee probe: Bible refusal unchanged, including first-turn `what?`.
- Live OpenAI BAT: **Pending** — isolated OpenAI credential absent.
