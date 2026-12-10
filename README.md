# AgentSphere — Project 09

Multi-tenant AI Agent, Knowledge & Workflow Automation Platform.

## Services and local ports
- Web: http://localhost:3030
- Express API: http://localhost:4030 (`/api/v1`, `/health`, `/api-docs`)
- FastAPI gateway/document pipeline: http://localhost:8030 (`/health`, `/docs`)
- PostgreSQL: 5460
- Redis: 6410
- Qdrant: 6340

These ports are intentionally distinct from the previous project ports.

## Run with Docker
1. Install Docker Desktop and start it.
2. Copy `.env.example` to `.env`.
3. Set strong values for `JWT_SECRET`, `ENCRYPTION_KEY`, and (if using a live provider) `OPENAI_API_KEY`.
4. Run:
   ```bash
   docker compose up --build -d
   docker compose ps
   ```
5. Open http://localhost:3030 and create an account. The first account creates its organization.
6. API docs: http://localhost:4030/api-docs and http://localhost:8030/docs.

## Run without Docker (optional)
- Start PostgreSQL, Redis and Qdrant using the ports in `.env`.
- API: `cd api && npm install && npm run migrate && npm run dev`
- Gateway: `cd gateway && python -m venv .venv && . .venv/bin/activate` (Windows: `.venv\\Scripts\\activate`), `pip install -r requirements.txt`, `uvicorn app.main:app --reload --port 8030`
- Web: `cd web && npm install && npm run dev`

## Configuration
All runtime configuration is environment-based. `.env.example` contains configuration keys only; replace its example secrets before use. Never commit `.env`.
`OPENAI_API_KEY` is optional: when present, the gateway uses the OpenAI adapter; otherwise the explicitly-labelled mock adapter is used. The mock is for local assessment and is not a production model integration.

## Included assessment coverage
See `docs/ASSESSMENT-MATRIX.md`. The repository contains the implementation, tests, OpenAPI endpoints, Docker Compose, CI workflow, architecture diagrams, Postman collection and incident/RCA template. Some evidence (live deployment, backups/restores, screenshots, CI run URL, real provider credentials) must be generated in your own environment and is not fabricated here.

## Security notes
- Tenant IDs are derived from the authenticated user, never accepted as an authorization boundary from the browser.
- Passwords are bcrypt-hashed; refresh tokens are hashed at rest.
- Provider secrets are encrypted with AES-256-GCM using `ENCRYPTION_KEY`.
- Tools are allowlisted and model output is treated as untrusted.
- Synthetic data only. Billing is a simulation, not payment processing.
- Configure HTTPS, backups, secret management and monitoring before production use.
