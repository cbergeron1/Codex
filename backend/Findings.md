# Backend Audit & Scalability Review

## Top 5 Scale Risks

1. **Unbounded Database Queries & Missing Pagination**: `/artifacts` and `/materials` endpoints fetch all records at once into memory (`SELECT * ...`). Under heavy load or increased data size, this will cause high memory allocation spikes and GC pressure, leading to out-of-memory errors (OOMs). **[Pattern: Pagination & Chunking]**
2. **Missing HTTP Server Timeouts**: `http.Server` in `main.go` has no `ReadTimeout`, `WriteTimeout`, or `IdleTimeout`. Malicious clients or slow connections can leak goroutines and file descriptors (Slowloris attack). **[Pattern: Timeouts Everywhere]**
3. **Missing Context Propagation**: Database queries in `api.go` (`db.DB.Query`) do not use `Context`. If an HTTP request is canceled by the client, the DB query continues running, wasting resources. **[Pattern: Context Propagation]**
4. **Unconfigured Database Connection Pool**: `sql.Open` is used in `db.go`, but `MaxOpenConns`, `MaxIdleConns`, and `ConnMaxLifetime` are never set. This can lead to connection exhaustion on the Postgres side or excessive connection churn. **[Pattern: Connection Pooling]**
5. **Untracked Goroutines & Unbounded External HTTP Calls**: `cron.go` makes `http.Get` calls without explicit timeouts and spawns `go fetchAndStoreMaterials(matList)` completely untracked. On shutdown, these are killed abruptly. Without `http.Client` timeouts, network stalls will leak goroutines indefinitely. **[Pattern: Goroutine Lifecycle & Bulkhead]**

---

## Findings Report

### Critical Severity 🔴

**1. Lack of HTTP Server Timeouts**

- **Where:** `main.go` -> `main()` (HTTP server instantiation)
- **Failure Mode:** Slowloris attacks or client stalls will exhaust server resources because the `http.Server` lacks timeouts. Goroutines will stay indefinitely blocked.
- **Standard/Pattern:** Timeouts Everywhere, Defense in Depth
- **Fix:** Set explicit `ReadTimeout` (e.g., 5s), `WriteTimeout` (e.g., 10s), `IdleTimeout` (e.g., 120s), and `ReadHeaderTimeout` on `http.Server`.
- **Load Impact:** Prevents unbounded goroutine, memory, and file descriptor leaks under external internet load.
- **Verification:** Use `slowhttptest` to verify connections are dropped after `ReadTimeout`.

**2. Missing Context Propagation in Handlers**

- **Where:** `api/api.go` -> `getArtifacts()`, `getMaterials()`
- **Failure Mode:** Disconnected clients don't cancel running DB queries, wasting DB CPU, bandwidth, and Postgres pool connections.
- **Standard/Pattern:** Context Propagation, Short-Circuiting
- **Fix:** Replace `db.DB.Query(...)` with `db.DB.QueryContext(r.Context(), ...)`.
- **Load Impact:** Frees database workers immediately when clients disconnect or timeout, significantly improving system throughput and resiliency under load spikes.
- **Verification:** Issue a slow query via HTTP, cancel the req via `curl`, and see if Postgres drops the query using `pg_stat_activity`.

---

### High Severity 🟠

**3. Unconfigured Database Connection Pool**

- **Where:** `db/db.go` -> `InitDB()`
- **Failure Mode:** Surges in traffic will overwhelm Postgres with too many active connections, or idle connections will be abruptly dropped by network firewalls.
- **Standard/Pattern:** Connection Pooling, Bulkhead
- **Fix:** Call `DB.SetMaxOpenConns()`, `DB.SetMaxIdleConns()`, and `DB.SetConnMaxLifetime()` immediately after `sql.Open`.
- **Load Impact:** Stabilizes database latency and connection setup times under bursty traffic; prevents Postgres "too many clients" error.
- **Verification:** Run `pgbench` or `k6` to observe stable TCP connection counts via netstat and Postgres metrics.

**4. External HTTP Calls Missing Timeouts**

- **Where:** `cron/cron.go` -> `fetchAndStoreArtifacts()`, `fetchAndStoreMaterials()`
- **Failure Mode:** Wiki API outages or slow responses will cause these cron jobs to hang forever because `http.Get` uses the default HTTP client with no timeout.
- **Standard/Pattern:** Timeouts Everywhere
- **Fix:** Instantiate a custom `http.Client` with an explicit `Timeout` (e.g., `Timeout: 15 * time.Second`).
- **Load Impact:** Prevents background scheduler goroutines from piling up and causing systemic memory starvation.
- **Verification:** Mock the wiki API with an `httptest.Server` that sleeps for 20 seconds; ensure the fetching function aborts early.

---

### Medium Severity 🟡

**5. Untracked Goroutines on Graceful Shutdown**

- **Where:** `cron/cron.go` -> `go fetchAndStoreMaterials(matList)`, and `main.go` -> `server.Shutdown()`
- **Failure Mode:** Application restarts (during deploy) abruptly terminate the async material scraping process, leaving DB in a partially updated or indeterminate state.
- **Standard/Pattern:** Goroutine Lifecycle & Graceful Shutdown
- **Fix:** Pass a `context.Context` to the job. Use a `sync.WaitGroup` injected into the router or singleton to keep `main.go` from exiting until background routines acknowledge the shutdown context and yield.
- **Load Impact:** Prevents data inconsistencies and avoids dropping long-running transactions during normal rollouts.
- **Verification:** Trigger a deep scrape, send `SIGTERM` to the process, and verify logs show a clean, delayed exit.

**6. Rate Limiting Missing on Public APIs**

- **Where:** `api/api.go` -> `SetupRouter()`
- **Failure Mode:** A single malicious or misconfigured IP can spam the fetch APIs, driving up DB CPU and potentially bringing down the service.
- **Standard/Pattern:** Rate Limiting, Abuse Controls
- **Fix:** Add a chi rate-limiting middleware (e.g., sliding window via Redis, or local in-memory token bucket utilizing `x/time/rate`).
- **Load Impact:** Safely throttles downstream database pressure and enforces fair usage.
- **Verification:** Exceed the rate limit via a concurrent `k6` test from a single IP and confirm receiving `429 Too Many Requests`.

**7. Automated Schema Migration Flaws**

- **Where:** `db/db.go` -> `SetupSchema()`
- **Failure Mode:** Executing inline `CREATE TABLE IF NOT EXISTS` is a known race condition in multi-instance deployments natively orchestrating upgrades.
- **Standard/Pattern:** Schema Safety / Idempotency
- **Fix:** Extract migrations into `.sql` files and leverage a specialized tool like `golang-migrate/migrate`. Prevent the app from writing schema modifications dynamically itself (Least Privilege).
- **Load Impact:** Avoids painful overlapping DB locks when Kubernetes scales up a ReplicaSet.
- **Verification:** Deploy 5 replicas simultaneously and observe DB locks avoiding deadlocks.

---

### Low Severity 🟢

**8. Lack of Structured Logging Strategy**

- **Where:** Entire codebase (uses standard `log` library)
- **Failure Mode:** Standard logs are strings; they are impossible to index structurally in systems like Datadog or ELK.
- **Standard/Pattern:** Structured Logging, Observability
- **Fix:** Migrate to `log/slog` (built-in out-of-the-box go standard) or `go.uber.org/zap`. Inject request IDs using middleware.
- **Load Impact:** Negligible; usually faster allocation rates when serialized directly to JSON.
- **Verification:** Examine standard out for strictly parsable `{"level":"info","msg":"..."}` strings.

**9. Missing Database Transaction Boundaries for Bulk Operations**

- **Where:** `cron/cron.go`
- **Failure Mode:** Inserts happen inside a sequential loop. A failure mid-loop leaves DB partially populated. High transaction overhead.
- **Standard/Pattern:** Transaction Boundaries & Isolation Levels
- **Fix:** Wrap the batch upserts in a `sql.Tx` (e.g., `db.BeginTx()`) or use batch insertion tools (like PGX's `CopyFrom`).
- **Load Impact:** Vastly increases Postgres insert throughput and reduces transaction envelope chatter.
- **Verification:** Profile batch insert execution time using pprof.

---

## Scalability & Concurrency Review

- **Goroutine Lifecycle & Worker Pools:**
  You are spinning up untracked goroutines (e.g., `go fetchAndStoreMaterials`). Over time, without an `http.Client` timeout, these leak. Furthermore, there are no worker pools; scraping iterate sequentially or blasts off concurrently unbounded. We should bound the concurrency using an errgroup or worker pool with channels.
- **Backpressure & Queueing:**
  None exists. APIs will accept all connections up to OS limits limits. The Postgres connections will bottleneck first, likely returning 500s on timeout. A rate limiter or connection limiter on the HTTP router is required to introduce HTTP 503 backpressure before the DB crashes.
- **Timeouts, Retries, Rate Limiting:**
  Virtually absent. The integration relies on network perfection. Missing `context.WithTimeout` on outgoing REST calls, no retry logic natively, and standard `http.DefaultClient` represents massive fragility.
- **Postgres Query Patterns:**
  Queries lack `LIMIT`/`OFFSET` and pagination boundaries. `SELECT * FROM artifacts` loads all materials JSON directly into memory before unmarshaling them into a flat array. Under high user loads, JSON marshaling of nested data becomes the #1 CPU/Memory allocation hotspot (N+1-like issue).
- **Contention, lock usage:**
  No explicit mutexes exist as Go relies on concurrent router execution. This is good! However, the lack of `context.Context` pushes concurrency lock burdens heavily onto Postgres.

---

## Operational Readiness Checklist

- [ ] **Metrics:** Expose `/metrics` using Prometheus (e.g., HTTP request latency, active goroutines, DB connection pool hits/misses).
- [ ] **Traces:** Integrate OpenTelemetry for distributed tracing to identify internal component delays (e.g., how much time an HTTP request spends waiting on Postgres).
- [ ] **Logs:** Adopt structural logging (`slog`) over generic output. Inject and carry `trace_id` and `request_id` context.
- [ ] **Liveness / Readiness Probes:** Add a `/healthz` read-only DB ping endpoint and `/readyz` for Kubernetes to orchestrate traffic shifts gracefully.
- [ ] **Alerts:** Define Service Level Objectives (SLOs). Setup alert policies via PromQL for Error Rates (>1%), High Tail Latency (p99 > 500ms), and PG Connection Pool exhaustion.
- [ ] **Secret Management:** Move from default plaintext DB passwords in code to injected Vault configurations or Kubernetes external secrets. Implement least-privilege (DML-only) credentials for the app.
- [ ] **Deploy Safety:** Separate DB migrations from application startup execution. Build Graceful Shutdown mechanics incorporating `sync.WaitGroup` to orchestrate in-flight async jobs yielding nicely. Limit container resource quotas (`cpu`/`memory`).
