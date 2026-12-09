# Wallet decisions

## Ledger and money

A transaction records one positive amount, an optional source, an optional destination and its status. A transfer is one row, so both legs commit together. PostgreSQL stores NUMERIC(18,2). GraphQL inputs and outputs are decimal strings and the service uses Prisma Decimal for comparisons. Thus 0.10 + 0.20 appears as "0.30", including its scale. The post-seed migration converts the original column, checks the endpoints and amount, and advances the three serial sequences beyond their explicit seed IDs. An exact, case-sensitive unique user name distinguishes Alice from alice.

## Balance and availability

The account_entries view gives every posting its direction. Only completed postings move the balance. Available funds subtract outgoing open holds. Incoming holds provide no spending power. A completed or failed child closes its parent hold in full. For example, the 80.00 hold on Alice's account 101 was captured for 64.50, so the difference of 15.50 becomes available again. The separate 300.00 hold remains open. History displays all events, including holds and failures, with signed amounts and stable chronological ordering.

## Monthly statistics

A row represents a UTC calendar month and one currency. Clients displaying more than one currency should select monthlyStats.currency. Income and expense are gross external cash flows with positive magnitudes. A refund or chargeback contributes according to its actual direction in the month it settles. Count measures completed external postings. Own-account transfers affect both accounts but contribute no external cash flow. Months without qualifying postings have no row. The FX desk is a separate owner and its two currency legs stay separate.

## Concurrent writes and retries

Every writer uses the same PostgreSQL transaction. An advisory lock on the UUID serializes retries. Reusing a UUID with the same normalized input returns the original receipt. A different payload returns CONFLICT. Next the writer locks the account rows in ascending ID order, reads available funds, and inserts the completed posting. READ COMMITTED gives the balance check a fresh snapshot after waiting for another writer. Different API replicas share these locks. Locks release on commit or rollback. Other writers must follow this protocol. Transfers across currencies require an exchange-rate contract and are rejected.

## Read consistency and cost

One repeatable-read transaction supplies one user's response. Field names are collected from selections, aliases and named fragments. A name lookup is followed by at most one account summary query, one history query and one monthly aggregation. Omitting transactions skips history loading. Conditional directives may still cause extra reads. Account, counterparty and hold lookups have indexes. Full history is returned as requested. For high-volume public access, introduce paginated history and bounded GraphQL query cost before opening the endpoint.

## Initialization and deployment

Compose starts PostgreSQL, applies the versioned Prisma migrations in a one-shot job, then starts two stateless API replicas behind nginx. Restarting the stack preserves the volume and Prisma's migration history. Seed data belongs to the template's data migration. A real customer deployment should use a separate migration baseline without demonstration data. A read-only readiness endpoint checks database access. The application runs as the node user and handles shutdown signals. The migration image includes the Prisma CLI. The serving image contains compiled JavaScript, schema and production dependencies. Image byte size and cold start time depend on the built platform and cache.

## Scope and access

This is a trusted-operator API. One bearer credential grants wallet-wide read and write access. Compose publishes nginx on loopback, with a documented local demo token and database password. Use a private network, TLS termination, secret injection and operator authorization before exposing it remotely. Customer self-service requires per-user authorization. Kubernetes, Helm, object storage and external CI services have no role in the requested local deployment.

## Template and authorship

The implementation keeps the Nest module, Prisma adapter, migration history, GraphQL, PostgreSQL and nginx. Database locks, decimal arithmetic and an independent migration job address concrete failure modes in the template conventions. Generated clients are reproducible from the locked dependencies. The existing module serves both reads and writes without additional network services. Node's built-in test runner exercises the real HTTP and database boundary. Codex implemented the changes, wrote this rationale and ran the checks recorded in the README.
