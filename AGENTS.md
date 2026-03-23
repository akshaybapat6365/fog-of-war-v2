READ ~/Projects/agent-scripts/AGENTS.MD BEFORE ANYTHING (skip if missing).

Project rules:
- This repo is a full-stack live battlespace monitor. `src/**`, `server/**`, `docs/**`, and tests are all valid ownership areas.
- Do not read from, import from, diff against, or copy from the old sibling `fog-of-war` project.
- Authentic data only: official/public sources and raw telemetry. No fabricated incidents, fake vessel tracks, invented confidence, or unlabeled inference.
- The product must stay useful even when sources degrade: show blind spots and disabled lanes honestly.
- Keep files under 500 LOC where practical. Split UI surfaces, parsers, and helpers before they bloat.
- Prefer source-specific parser fixtures and tests before broad refactors.
- Keep the map as one surface among several. Non-map panels must carry equal operational weight.
- Any new external skill or workflow added for this repo should be documented in `docs/`.
- Before handoff, run the full gate: `npm run lint`, `npm test`, `npm run build`, `npm run test:e2e`.
