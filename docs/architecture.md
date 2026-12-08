# Architecture, data model & API

## Pipeline (from the blueprint)
Data collection → cleaning/validation → exploratory analysis → metric definitions → statistical & forecast
analysis → dashboard → decision recommendations (insight engine).

```mermaid
flowchart LR
    subgraph Clients
        W[Placement Analytics web app<br/>React + TypeScript, frontend/]
        D[Streamlit analyst view<br/>dashboard/, optional]
        S[Swagger UI /docs<br/>or scripts]
    end
    subgraph API["FastAPI service (app/api.py)"]
        MW[Request-ID, timing, rate limit,<br/>security headers middleware]
        AU[API-key auth + role permissions<br/>app/auth.py]
        IN[Ingestion: validation, dedupe<br/>app/ingest.py]
        AN[Analytics engine<br/>metrics · tests · model · forecast · insights<br/>app/analytics.py]
        AD[Admin: audit, config, users, feedback]
    end
    DB[(SQLite<br/>app/db.py migrations)]
    CSV[/CSV upload/] --> IN
    W -- "same-origin JSON + X-API-Key" --> MW
    D -- "HTTPS/JSON + X-API-Key" --> MW
    S --> MW
    MW --> AU --> IN & AN & AD
    IN --> DB
    AN --> DB
    AD --> DB
    GEN[scripts/generate_data.py<br/>simulated SRM KTR-style data] --> CSV
```

**Why these components (and not more):** FastAPI gives validation and an OpenAPI contract for free;
the web app is a static Vite build that FastAPI serves from the same origin (no CORS, one port), with charts
drawn directly in SVG (d3-scale/d3-shape for maths only) so every mark, label and tooltip follows the
project's chart rules; Streamlit remains as a quick analyst view in pure Python; SQLite needs no server for a single-institution MVP
and the schema is standard SQL that ports to PostgreSQL (swap `app/db.py`'s connector). Power BI/Metabase,
a warehouse and PostgreSQL were left out because nothing in the MVP scope needs them.

## Central workflow: run insight report
```mermaid
sequenceDiagram
    actor O as Placement officer
    participant UI as Dashboard
    participant API as FastAPI
    participant E as Analytics engine
    participant DB as SQLite
    O->>UI: Generate insight report
    UI->>API: POST /api/v1/insights/run (X-API-Key)
    API->>DB: lookup key hash, check run:insights
    API->>DB: load students, offers, config
    API->>E: generate_insights(frame, offers, config)
    E-->>E: completed batches only · Wilson CIs · chi-square / Mann-Whitney · logistic model (5-fold CV vs baseline) · support list
    E-->>API: ranked insights + evidence + caveat
    API->>DB: INSERT insight_reports, audit_events
    API-->>UI: 201 {id, insights[], model, overall}
    UI-->>O: cards by severity, evidence, download JSON
```

## ER diagram
```mermaid
erDiagram
    users ||--o{ upload_jobs : uploads
    users ||--o{ insight_reports : runs
    users ||--o{ feedback : gives
    users ||--o{ audit_events : performs
    users ||--o{ app_config : updates
    upload_jobs ||--o{ rejected_rows : has
    upload_jobs ||--o{ students : "source of"
    upload_jobs ||--o{ offers : "source of"
    students ||--o{ offers : receives
    companies ||--o{ offers : makes

    users { int id PK
        text username UK
        text role "admin|analyst|viewer|student"
        text api_key_hash UK "SHA-256"
        int active
        text created_at
        int student_id FK "only for role student" }
    upload_jobs { int id PK
        text filename
        text file_sha256
        int uploaded_by FK
        text status
        int rows_received
        int students_new
        int students_updated
        int offers_new
        int rows_duplicate
        int rows_rejected
        text created_at }
    rejected_rows { int id PK
        int job_id FK
        int row_number
        text errors "JSON"
        text raw "JSON" }
    students { int id PK
        text student_ref UK
        int batch_year
        text department
        real cgpa "0-10"
        real tenth_pct
        real twelfth_pct
        int backlogs
        int internships
        int certifications
        int projects
        int aptitude_score
        int communication_score
        int source_job_id FK
        text created_at
        text updated_at }
    companies { int id PK
        text name UK
        text tier }
    offers { int id PK
        int student_id FK
        int company_id FK
        real package_lpa
        text offer_date
        int source_job_id FK
        text created_at }
    insight_reports { int id PK
        text params "JSON"
        text result "JSON"
        int created_by FK
        real duration_ms
        text created_at }
    feedback { int id PK
        int user_id FK
        text page
        int rating "1-5"
        text comment
        text created_at }
    audit_events { int id PK
        text request_id
        int user_id FK
        text action
        text entity
        text entity_id
        text detail "JSON"
        text created_at }
    app_config { text key PK
        text value
        int updated_by FK
        text updated_at }
```
Constraints: CHECK ranges on every numeric field, `UNIQUE(student_id, company_id)` on offers, foreign keys
enforced (`PRAGMA foreign_keys=ON`), indexes on `(batch_year, department)`, `offers.student_id`,
`audit_events.created_at`. Migrations are versioned with `PRAGMA user_version` (`app/db.py::MIGRATIONS`).

## API contract (v1)
Full machine-readable contract: [`openapi.json`](openapi.json) (regenerate: `python scripts/export_openapi.py`);
interactive: `http://127.0.0.1:8800/docs`.

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/health` | none | liveness + DB check, schema version |
| GET | `/api/v1/me` | any | current user, role, permissions |
| GET | `/api/v1/me/status` | read:self | a student's own record, offers, group comparison, tips (record taken from the key, never the request) |
| POST | `/api/v1/uploads` | upload | CSV import with validation/dedupe (≤ 5 MB, .csv) |
| GET | `/api/v1/uploads`, `/uploads/{id}` | read:uploads | job history, rejected rows with reasons |
| GET | `/api/v1/students` | read:students | paginated list, filters batch/department/placed |
| GET/PATCH | `/api/v1/students/{ref}` | read/write:students | detail with offers / update attributes |
| POST | `/api/v1/students` | write:students | create one student |
| POST | `/api/v1/students/{ref}/offers` | write:students | record an offer |
| GET | `/api/v1/analytics/summary` | read:aggregates | KPIs with 95% CI |
| GET | `/api/v1/analytics/breakdown?by=` | read:aggregates | by department, batch_year, cgpa_band, internship_group, backlog_group |
| GET | `/api/v1/analytics/recruiters` | read:aggregates | companies and tiers |
| GET | `/api/v1/analytics/trend-by?by=` | read:aggregates | per-group rate by batch (small multiples) |
| GET | `/api/v1/demo/accounts` | none, localhost only | demo keys when `PA_DEMO_LOGIN=1` (local demos only) |
| GET | `/api/v1/analytics/stat-tests` | read:aggregates | chi-square, Mann-Whitney, two-proportion, Spearman |
| GET | `/api/v1/analytics/model` | read:aggregates | logistic model: CV AUC/Brier vs baseline, standardised coefficients |
| GET | `/api/v1/analytics/forecast` | read:aggregates | next-batch rate, backtest of 3 methods |
| GET | `/api/v1/analytics/at-risk` | read:at_risk | current-batch support list (audited) |
| POST | `/api/v1/insights/run` | run:insights | **central action**: generate and store insight report |
| GET | `/api/v1/insights`, `/insights/{id}` | read:insights | report history / detail |
| POST/GET | `/api/v1/feedback` | write:feedback / read:feedback | user feedback |
| GET | `/api/v1/audit` | admin:audit | audit trail, filter by action |
| GET/PUT | `/api/v1/config` | admin:config | thresholds, current batch, retention |
| GET/POST | `/api/v1/users`, PATCH `/users/{u}/deactivate` | admin:users | user & key management |

**Conventions:** pagination `limit` (1–200, default 50) + `offset`, responses `{items,total,limit,offset}`.
Errors always `{"error": {"code", "message", "request_id", "details?"}}` with stable codes:
`UNAUTHORIZED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404, `DUPLICATE` 409, `INVALID_CSV` 400,
`NO_CHANGES` 400, `FILE_TOO_LARGE` 413, `UNSUPPORTED_FILE` 415, `VALIDATION_ERROR` 422,
`INSUFFICIENT_DATA` 422, `RATE_LIMITED` 429 (with `Retry-After`), `INTERNAL_ERROR` 500. Every response carries
`X-Request-ID`, `X-Response-Time-ms` and the security headers listed in `operations.md`.

## Role matrix
| Permission | student | viewer | analyst | admin |
|---|:-:|:-:|:-:|:-:|
| read:self | ✓ | | | |
| write:feedback | ✓ | ✓ | ✓ | ✓ |
| read:aggregates, read:insights | | ✓ | ✓ | ✓ |
| read/write:students, upload, read:uploads, run:insights, read:at_risk | | | ✓ | ✓ |
| admin:users, admin:audit, admin:config, read:feedback | | | | ✓ |
