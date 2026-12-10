# Architecture

```mermaid
flowchart LR
  U[Browser / Next.js :3030] -->|JWT REST| A[Express API :4030]
  A --> P[(PostgreSQL)]
  A --> R[(Redis)]
  A --> G[FastAPI Gateway :8030]
  G --> Q[(Qdrant)]
  G --> O[OpenAI API or explicit Mock]
```

## Ownership and trust boundaries
- Next.js owns presentation and client-side interaction only.
- Express owns identity, tenant membership, authorization, agents, prompt versions, tool registry, execution records, approvals, usage, billing simulation and audit history.
- FastAPI owns document parsing/chunking, vector indexing/retrieval and model-provider requests.
- PostgreSQL is the system of record. Qdrant stores tenant-tagged document chunks. Redis is provisioned for cache/job integration; this baseline does not claim a durable worker queue.
- Tenant identity is read from the verified JWT. Every tenant-owned SQL query includes the authenticated organization ID. Retrieval applies a tenant filter in Qdrant.
