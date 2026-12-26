# REFINEMENT 03 — Authentication & Onboarding Security Closure

Date: 25 December 2026  
Environment: isolated localhost only  
Catalyst One review URL: http://localhost:3000/login  
COMPASS: http://127.0.0.1:3001  
Database: isolated loopback certification database  
HEAD: `ad63d071727c1a2059f983b885525fd7b84fb209`  
Branch: `develop/compass-saarathi-marketplace`  
Hostinger production freeze remains in force. Production hosts, production databases, and production migrations were not contacted. No commit, push, or deploy was performed.

## 1. Three-gate investigation

### Gate 1 — Data and SSOT

| Capability | Authoritative path |
|---|---|
| Public sign-in | `/login` · `POST /api/auth/login` |
| Public organisation registration | `POST /api/auth/register-organization` · `organizationOnboardingService.registerOrganization` |
| Employee invitation | Administrator user create / reset · Enterprise Invitation Engine (`internal_employee`) |
| Partner activation | `/activate/[token]` · Wealth Partner invitation adapter |
| COMPASS customer onboarding | COMPASS host on port 3001 |

### Gate 2 — Root cause

The public login screen exposed **Create Organization** and **Accept Invitation**. Direct URL `/create-organization` rendered a tenant + Super Administrator registration form. `POST /api/auth/register-organization` accepted unauthenticated payloads and created an organisation plus `SUPER_ADMIN`. Public `/accept-invitation` accepted work email plus temporary password without a token, expiry, or single-use control.

### Gate 3 — Architecture

Constitutional Health Check: **GREEN**. Multi-organisation models, invitation engine tables, RBAC, employee administration, COMPASS onboarding, and referral / Wealth Partner activation were preserved. Public registration is closed behind a Founder reactivation flag. No production migration was required.

## 2. Implementation summary

- Removed Create Organization and Accept Invitation from the public login screen.
- Retained Work Email, Password, Show/Hide Password, Remember Me, Forgot Password, and Sign In.
- `/create-organization` now redirects to `/login`.
- `GET` and `POST /api/auth/register-organization` return **403** `PUBLIC_ORGANIZATION_REGISTRATION_DISABLED`. The service method denies the same request, covering any remaining server caller. No Next.js server action existed for this path.
- Administrator-created employees now receive a time-limited, single-use invitation bound to organisation, role, and branch / department.
- Invitation acceptance requires the token, preserves assigned role, and cannot be replayed.
- Unauthenticated user creation returns **401**. An ADMIN cannot assign `SUPER_ADMIN`.

## 3. Before and after screenshots

| Evidence | Path |
|---|---|
| Before login | `docs/refinement-03-auth-onboarding-security/screenshots/before-login-1440.png` |
| After login | `docs/refinement-03-auth-onboarding-security/screenshots/after-login-1440.png` |
| Before create-organization URL | `docs/refinement-03-auth-onboarding-security/screenshots/before-create-organization-1440.png` |
| After create-organization URL | `docs/refinement-03-auth-onboarding-security/screenshots/after-create-organization-direct-url.png` |
| Before accept-invitation | `docs/refinement-03-auth-onboarding-security/screenshots/before-accept-invitation-1440.png` |
| After accept-invitation without token | `docs/refinement-03-auth-onboarding-security/screenshots/after-accept-invitation-no-token.png` |

## 4. Targeted BAT

Evidence: `SECURITY-BAT.json`, `SECURITY-BAT-REMAINING.json`, `SECURITY-BAT-CONSOLIDATED.json`.

| Check | Result |
|---|---|
| Login no longer shows Create Organization / Accept Invitation | Pass |
| Login retains required controls and branding | Pass |
| Direct `/create-organization` lands on login | Pass |
| Public registration API denied; organisation count unchanged | Pass |
| Invitation without token denied | Pass |
| Unauthenticated employee create denied | Pass |
| VIEWER and ADMIN privilege escalation denied | Pass |
| Admin invitation issued, 7-day TTL, role/branch bound | Pass |
| Invitation accept preserves VIEWER; replay and expiry denied | Pass |
| Administrator sign-in still succeeds | Pass |
| COMPASS host and partner activation landing remain available | Pass |

The first pack stopped after registration denial because the review server restarted on the memory threshold. Remaining checks passed after restart. Passed checks were not repeated.

## 5. Localhost review

Open http://localhost:3000/login

---

## Business & Functional Certification Report

### Development
- Build Status: ⚠️ Isolated production build not re-run in this refinement; TypeScript passed
- TypeScript Status: ✅
- Lint Status: ✅ targeted lint; one pre-existing unused-import warning on `/api/admin/users`
- Smoke Test Status: ✅ login 200
- Verify Script Status: ✅ security BAT engineering gate only

### E2E Business Scenario
- Scenario ID: REFINEMENT-03-E2E-001
- Scenario Pack path: `docs/refinement-03-auth-onboarding-security/CERTIFICATION-REPORT.md`
- Live run Status: ✅ Pass
- Environment URL: http://localhost:3000/login
- Related domains covered: public login, organisation registration denial, employee invitation, RBAC, COMPASS host, partner activation landing
- Evidence: login screen closed; backend 403 on registration; invitation TTL / single-use / role-branch binding observed

### Git
- Branch: `develop/compass-saarathi-marketplace`
- Commit Status: ⏸️ Not requested
- Working tree: uncommitted certified work present, including earlier preserved milestones

### Production identity (Gate 0)
- Tested hostname: localhost
- Environment: local isolated
- Hosting platform: local Next.js review server
- Deployment branch: not applicable
- Applicable release: unverified
- Deployed-release evidence: local working tree only
- Database target: isolated certification database
- Execution timestamp: 2026-12-24T18:55:00.000Z
- Test results: pass
- Unresolved blockers: Founder morning review

Do not substitute the local Git commit for a deployed release.

### Deployment
- Deployment Status: not authorised
- Tested URL: http://localhost:3000/login

### Authentication
Authentication: ✅ Unchanged

### Implementation Summary
- Changed: public login entry points; public organisation registration denial; token-bound employee invitations; privilege assignment guard
- Files modified: login form, create-organization page, middleware, register/accept APIs, invitation engine employee adapter, user administration, certification evidence
- Architectural decisions: public registration closed by flag; multi-organisation architecture retained; partner activation route retained
- Completed: scoped security closure and targeted BAT
- Partially Completed: None
- Pending: Founder morning approval

### Final Status
🟡 Partially Ready — isolated BAT passed; Founder review pending. Not Business Certified.
