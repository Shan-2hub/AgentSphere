# Incident simulation and RCA worksheet

Use synthetic tenants and test documents only. Capture request IDs, timestamps, relevant sanitized logs, reproduction steps, root cause, regression test and prevention.

| Scenario | Reproduction | Expected control | Evidence to capture |
|---|---|---|---|
| Token-cost spike | Repeatedly run a bounded agent until tenant quota is reached | Monthly execution quota returns HTTP 429 | Usage response and API log |
| Runaway loop | Configure a request with max_steps above allowed range | Pydantic/Express bounds max steps to 20 and configured server cap | Validation response |
| Provider outage | Use an invalid provider key or temporarily block provider access | Timeout/502 response; execution marked failed | Trace status and sanitized log |
| Cross-tenant retrieval | Create two organizations, ingest separate docs, query from each | Qdrant filter uses authenticated tenant ID | Show no cross-tenant result |
| Unauthorized tool | Register tool disabled; attempt to run agent with proposal | Tool registry is not executable by default; approval required | Tool config and approval record |
| Incorrect tool action | Submit malformed tool schema/action | Reject at validation boundary; never execute untrusted model output | Error response and regression test |

## RCA template
- Incident:
- Impact:
- Detection:
- Reproduction:
- Root cause:
- Corrective change:
- Regression test:
- Prevention/monitoring:
- Remaining limitation:
