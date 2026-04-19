# Frontend Security & Architecture Findings Report

**Date:** 2026-02-25  
**Scope:** `frontend/` directory (Next.js App Router, React, TypeScript)

---

## 🏆 Top 5 Risks to Production

1. **Critical XSS Vulnerability:** `dangerouslySetInnerHTML` in the Tooltip exposes the app to Stored/Reflected XSS from the `/api/materials` endpoint.
2. **Exposed Server API Structure:** Rendering the entire root page as a Client Component exposes internal API structures and endpoints directly to users bypassing Next.js server security boundaries.
3. **Missing Security Headers & CSP:** Lack of a Content Security Policy and secure headers (HSTS, frame-options) leaves the app vulnerable to Clickjacking and prevents defense-in-depth against XSS.
4. **No Dependency Supply-Chain Checks:** Lack of automated NPM audits or security linting creates a blind spot for malicious or vulnerable third-party packages.
5. **Client-Side Denial of Service:** Missing fetch timeouts and error handling means API hangs will freeze the client UI indefinitely without fallback or recovery.

---

## 🛑 Critical Severity

### 1. Cross-Site Scripting (XSS) via `dangerouslySetInnerHTML`

- **Where:** `src/app/page.tsx` (Line 85) – `<li key={idx} dangerouslySetInnerHTML={{ __html: reqHtml }} />`
- **Risk:** If the API (`/api/materials`) echoes unsanitized user input or is compromised, an attacker can execute arbitrary JavaScript in the victim's browser. This is a severe Stored XSS vulnerability that can lead to session hijacking or unauthorized actions.
- **Standard/Pattern:** OWASP XSS Prevention, React Security (Avoid `dangerouslySetInnerHTML`).
- **Fix:** Replace HTML rendering with structured data (e.g., passing a list of string requirements) and mapping them to React text nodes. If HTML *must* be rendered, use `DOMPurify` to sanitize `reqHtml` before rendering.
- **Verification:** Inject `<img src=x onerror=alert('XSS')>` into the backend database for a requirement and verify it renders as text rather than executing on the frontend.

---

## 🚨 High Severity

### 2. Suboptimal Next.js App Router Architecture (Client-Side Data Exposure)

- **Where:** `src/app/page.tsx` (Entire file is `"use client"`)
- **Risk:** By making the root page a Client Component, all data fetching (`/api/artifacts`, `/api/materials`) happens on the client. This exposes the backend API URL directly to the user (increasing attack surface) and forces the client to download more JavaScript, impacting performance (Bundle Size) and Time to Interactive.
- **Standard/Pattern:** Next.js Server Components boundary, Principle of Least Privilege (Data exposure), Next.js data fetching patterns.
- **Fix:** Refactor `page.tsx` into a Server Component. Fetch `allArtifacts` and `materialsData` on the server securely, and pass only the necessary JSON down to a dedicated `<LedgerInteractive>` Client Component.
- **Verification:** Inspect the browser network tab; there should be no direct XHR/fetch calls from the browser to `/api/artifacts` or `/api/materials` on initial load.

### 3. Missing Content Security Policy (CSP) & Security Headers

- **Where:** `next.config.ts`, `src/app/layout.tsx`
- **Risk:** Without a CSP, the browser cannot prevent unauthorized scripts from running if an XSS injection occurs. Lacking HTTP Strict-Transport-Security (HSTS) and X-Frame-Options exposes users to Clickjacking and downgrade attacks.
- **Standard/Pattern:** Content Security Policy (CSP), OWASP Secure Headers Project.
- **Fix:** Add a `headers()` async function in `next.config.ts` returning a strict CSP, `Strict-Transport-Security`, `X-Frame-Options`, `X-Content-Type-Options`, and `Referrer-Policy`.
- **Verification:** Run `curl -I <app-url>` and verify the presence of `Content-Security-Policy` and other security headers.

---

## ⚠️ Medium Severity

### 4. Lack of Dependency Supply-Chain Controls

- **Where:** `package.json`
- **Risk:** No linting rules for security (`eslint-plugin-security`) or automated audit scripts means vulnerable packages or malicious typosquatting dependencies could be introduced silently.
- **Standard/Pattern:** Dependency supply-chain controls, Secure SDLC.
- **Fix:** Add `eslint-plugin-security`, update the Next.js `lint` script, and enforce an `npm audit --audit-level=high` check in your CI/CD pipeline. Use `package-lock.json` rigidly (`npm ci`).
- **Verification:** Run `npm audit` and ensure the build fails if high-severity vulnerabilities are present.

### 5. Client-Side DoS via Indefinite Fetch (Missing Timeouts/Error Handling)

- **Where:** `src/app/page.tsx` (Lines 153-179 `fetchData`)
- **Risk:** The `fetch` calls lack `AbortController` timeouts. If the API drops connections or hangs, the client app will spin indefinitely in a "Loading artifacts..." state, causing resource exhaustion and frustrating UX.
- **Standard/Pattern:** Robustness Principle, Secure error handling.
- **Fix:** Wrap fetches in a `try/catch/finally`, implement an `AbortSignal` with a 5-second timeout, and present a meaningful error boundary to the user upon failure.
- **Verification:** Simulate network delay (e.g., using browser dev tools to throttle network or block the API port) and confirm the UI handles the timeout gracefully.

---

## ℹ️ Low Severity

### 6. Information Disclosure (Framework Fingerprinting)

- **Where:** `next.config.ts`
- **Risk:** Next.js sends `X-Powered-By: Next.js` by default. This aids automated scanners in targeting Next.js specific vulnerabilities.
- **Standard/Pattern:** CWE-200: Exposure of Sensitive Information, Security through Obscurity (as defense-in-depth).
- **Fix:** Add `poweredByHeader: false` to `nextConfig` in `next.config.ts`.
- **Verification:** Inspect HTTP response headers and ensure `X-Powered-By` is absent.

### 7. Accessibility (A11y) & Keyboard Trap Risks

- **Where:** `src/app/page.tsx` (Lines 447-456, Manual `tabIndex` & DOM querying)
- **Risk:** Using manual `document.querySelectorAll(".quantity-input")` and `focus()` based on specific key presses (`Tab` + `Shift`) is brittle. If the DOM changes slightly, this can lead to keyboard traps or unexpected focus jumps, ruining the experience for screen reader users and keyboard navigators.
- **Standard/Pattern:** WCAG 2.1 AA Keyboard Navigation, ARIA best practices.
- **Fix:** Use semantic HTML forms, CSS `:focus-within`, or robust headless accessible primitives (like Radix UI / React Aria) instead of manually hijacking the Tab key with DOM queries.
- **Verification:** Unplug the mouse and navigate the entire application using only `Tab`, `Shift+Tab`, `Space`, `Enter`, and Arrow keys. Test with Axe DevTools.
