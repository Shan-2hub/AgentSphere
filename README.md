# AgentSphere

**Multi-Tenant AI Agent, Knowledge & Workflow Automation SaaS**

AgentSphere is an advanced SaaS capstone for creating and managing organization-scoped AI agents, prompts, tools, knowledge documents, approvals, execution traces, and usage.

## Technology Stack

- **Frontend:** Next.js, TypeScript, Tailwind CSS
- **API:** Node.js, Express.js
- **AI Gateway:** Python, FastAPI
- **Data:** PostgreSQL, Qdrant
- **Infrastructure:** Docker Compose, Redis (optional integration)
- **Automation & Quality:** GitHub Actions

## Core Modules

- Authentication and organization workspaces
- Role-based access and tenant-scoped data access
- Agent configuration and prompt versioning
- Tool registry with tools disabled by default
- Document ingestion and knowledge indexing
- Execution traces, approvals, audit events, and usage views

## Local Development

Use the environment template and Docker Compose configuration in the source repository. Configure secrets locally; never commit production credentials.

Local development ports used by this project:

| Component | URL |
|---|---|
| Web | http://localhost:3030 |
| Express API | http://localhost:4030 |
| FastAPI gateway | http://localhost:8030 |

## Project Status and Scope

This repository currently contains the project overview. Application source, deployment configuration, and assessment evidence must be added from the tested working project folder.

Some integrations require external credentials and hosted services. AI provider calls require a configured provider API key; local development may use a deterministic mock provider. Billing is simulated, the embedding implementation is a baseline rather than a production semantic embedding system, and external tool execution/worker orchestration are not represented as production-ready capabilities.

## Security Notes

- Keep `.env` files and production secrets out of Git.
- Use dedicated production credentials and isolated database resources or schemas.
- Validate tenant isolation and authorization before production use.

## License

No license has been added yet.