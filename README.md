# Shop-floor App Commons

[Open the demo](https://zionxai5000.github.io/shopfloor-app-commons/)

Commons demonstrates how a manufacturing team could compose and support local shop-floor applications using approved components, shared data definitions and a governed application lifecycle. ArsenalOS and Forge appear as proposed enterprise integration points. Existing MES, PLM, ERP and QMS platforms retain their authority.

## Explore the prototype

- **Architecture** opens a map of the request, approved catalog, composition, validation, execution, monitoring and registry. Select any component for its interfaces, controls, dependencies and production boundary.
- **Guided demo** runs a clean, deterministic, four-minute synthetic scenario. Use Next and Previous to move through it, Presenter notes for talking points, and Reset walkthrough to replay it.
- **Advanced exploration** includes the existing catalog, builder, station board, Gemba findings, registry, governance and standards views. Changes in this mode persist in this browser. Use Reset demo data to restore the fixtures.

| Time | Demonstration |
| --- | --- |
| 0:00–0:30 | Start with a scheduled frame splice operation at KS-04. Ask what evidence a mechanic needs to begin. |
| 0:30–1:00 | Trace the request through the map. Point out the shared paved road and proposed enterprise boundary. |
| 1:00–1:40 | Compose the gate from approved blocks. Show the versions used by the composition. |
| 1:40–2:20 | Open the flagged operation. Explain why DR-114’s expired calibration blocks operational readiness. |
| 2:20–3:00 | Assign the compatible DR-208 as the simulated tool crib. Show the recalculated decision and the separate manufacturing release boundary. |
| 3:00–3:35 | Register the manifest, record an independent simulated IT review and promote the version. |
| 3:35–4:00 | Identify the events needed to measure queue time, time to resolve exceptions and first-pass results. |

## Boundaries

The prototype uses synthetic manufacturing records, policy decisions and reviewing personas. The site has no enterprise authentication or production backend. Control mappings illustrate prospective review evidence. Formal manufacturing release remains an authorized process in the relevant enterprise system. Manufacturing estimates use fixture assumptions and the app does not report measured savings.

The default walkthrough runs without an AI account, keys or network requests after the assets load. Advanced Builder can optionally request AI composition suggestions. Its key is held in memory. Composition and promotion still use deterministic checks, and AI has no release authority.

A production implementation would require enterprise identity, RBAC and ABAC, server-side validation, a governed ontology, managed model and API gateways, approved connectors, event contracts, observability, durable audit, and controlled CI/CD. Palantir Ontology and Databricks are candidate integration technologies.

## Verify locally

```sh
npm ci
npm run check
npm run build
npx playwright install chromium
PLAYWRIGHT_BUNDLED_CHROMIUM=1 npm run axe
npm run dev
```

Browser checks exercise the built app and include automated axe accessibility scans. The same build uses relative asset paths for GitHub Pages. The Pages workflow validates pull requests and publishes validated pushes to `main`.
