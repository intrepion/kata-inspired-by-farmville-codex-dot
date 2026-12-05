# Sprout & Soil coverage

From the repository root, use Node 24:

```sh
npm ci --ignore-scripts
npm ci --prefix tools/coverage-tooling --ignore-scripts
npx --no-install playwright install chromium --only-shell
npm run coverage:report
```

The opt-in report combines the Node engine tests and localhost Chromium tests under one
Istanbul instrumentation scheme. It counts all three authored runtime TypeScript files
once, checks that TypeScript emits the checked-in JavaScript, and starts the coverage
map with every file uncovered. Browser counters are captured before reload and teardown;
coverage fails to produce a result if a test fails. Browser requests are limited to the
local app, and the report requires a working WebGL2 canvas to avoid silently measuring
only the accessible fallback.

See the report for raw line and branch counts, and the per-file breakdown. Locally, each
run keeps its receipt under the ignored `coverage/` directory. The optional GitHub
report workflow checks out the exact PR head and publishes the same summary. The
coverage goal is report-only: neither the report nor a percentage is a release gate.
