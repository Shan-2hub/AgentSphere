# Configuration reference

| Variable | Purpose |
|---|---|
| DATABASE_URL | PostgreSQL connection |
| REDIS_URL | Redis connection |
| QDRANT_URL | Vector database endpoint |
| JWT_SECRET | JWT signing secret; use a strong random value |
| ENCRYPTION_KEY | 32-byte hex key for AES-256-GCM secret encryption |
| OPENAI_API_KEY | Optional live OpenAI provider key |
| OPENAI_MODEL | Model selected by gateway |
| MAX_AGENT_STEPS | Server-side orchestration bound |
| MAX_MONTHLY_EXECUTIONS | Default policy reference; per-org limit stored in PostgreSQL |
| UPLOAD_MAX_MB | API upload size limit |

Do not paste keys into source code, screenshots, tickets or chat. Use your hosting provider's secret manager in deployed environments.
