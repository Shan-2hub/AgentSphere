# Data flow

```mermaid
sequenceDiagram
  participant B as Browser
  participant E as Express API
  participant DB as PostgreSQL
  participant F as FastAPI
  participant V as Qdrant
  B->>E: Sign up / sign in
  E->>DB: Create user + organization / verify password
  E-->>B: JWT
  B->>E: Create agent / run agent (JWT)
  E->>DB: Tenant-scoped agent + quota lookup
  E->>F: Validated generation request
  F->>F: OpenAI adapter or labelled mock adapter
  F-->>E: Output + usage + trace steps
  E->>DB: Persist execution, approval and audit
  E-->>B: Execution response
  B->>E: Upload document
  E->>F: File + tenant metadata
  F->>V: Tenant-tagged chunks
  B->>E: Knowledge search
  E->>F: Tenant ID + query
  F->>V: Filter by tenant ID
  F-->>E: Retrieved chunks
  E-->>B: Results
```
