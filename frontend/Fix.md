# Prioritized Fix Plan

This plan organizes the findings from the audit into a sequential roadmap, prioritizing critical security vulnerabilities (Quick Wins) before moving to larger structural refactors and UI/UX polish.

## Phase 1: Quick Wins & Critical Security (Immediate)

*These items take minimal effort but drastically reduce the application's attack surface.*

- [ ] **Fix XSS Vector in Tooltip:**
  - Locate `dangerouslySetInnerHTML` in `src/app/page.tsx`.
  - Refactor the API to send an array of clean strings, OR install `dompurify` (`npm install dompurify @types/dompurify`) and wrap `reqHtml` before rendering.
- [ ] **Harden `next.config.ts`:**
  - Add `poweredByHeader: false`.
  - Add an `async headers()` configuration to define:
    - `Content-Security-Policy` (restrict `default-src`, `script-src`, `connect-src`).
    - `X-Frame-Options: DENY`.
    - `X-Content-Type-Options: nosniff`.
    - `Referrer-Policy: strict-origin-when-cross-origin`.
    - `Strict-Transport-Security`.
- [ ] **Add Dependency Security Controls:**
  - Add an `"audit"` script to `package.json`: `"audit": "npm audit --audit-level=high"`.
  - Add `eslint-plugin-security` to `devDependencies` and configure it in `eslint.config.mjs`.

## Phase 2: Structural Architecture & Reliability (Short-term)

*These items improve Next.js performance, bundle sizes, and network reliability.*

- [ ] **Implement Server Components Boundary (RSC):**
  - Rename `src/app/page.tsx` to `src/components/LedgerInteractive.tsx`.
  - Create a new `src/app/page.tsx` that is a **Server Component** (remove `"use client"`).
  - Move the `fetch()` logic for `/api/artifacts` and `/api/materials` to the Server Component.
  - Pass the fetched data as initial props to the `<LedgerInteractive>` component.
- [ ] **Improve Fetch Resiliency:**
  - In the new Server Component fetches, implement `try/catch` blocks.
  - Use `AbortController` (or Next.js `fetch` `timeout` patterns) to enforce a max wait time of ~5 seconds.
  - Return sensible fallback data or render a Server-Side Error boundary (`error.tsx`) if the backend is down.

## Phase 3: Accessibility Polish & Code Health (Mid-term)

*These items ensure the application scales properly and remains usable for all users.*

- [ ] **Refactor Keyboard Navigation:**
  - Remove brittle `document.querySelectorAll` tab-hijacking in the item tables.
  - Ensure native Tab indexing works seamlessly. If custom tabbing is needed, utilize React `useRef` arrays internally instead of querying the global DOM.
- [ ] **Enhance Screen Reader Support (ARIA):**
  - Add an `aria-live="polite"` region to announce the number of search results when querying. Example: `"10 artifacts found"`.
  - Ensure contrast ratios in `globals.css` meet WCAG AA standards (especially for the dark mode aesthetic).
