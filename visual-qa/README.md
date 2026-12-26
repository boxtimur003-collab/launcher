# Isolated visual QA (temporary QA branch only)

Tests actual desktop/mobile UI components, their CSS and the extracted appearance-only web controller. The outer chrome and catalog/chat rows are synthetic. Does not launch installed Windows or Android applications, Firebase auth, an account, Modrinth downloads, production APIs, or a release. Source SHA receipts and fixture SHA receipts accompany results. Browser traffic is restricted to the test's own loopback server and fixture storage is namespaced. Screenshots contain only synthetic QA values.

On the designated QA branch, the independent workflow installs pinned Python Playwright, its matching official Chromium and normal source dependencies. No credentials/secrets are required. No deployment steps run. Trigger on push to qa/visual-ui-dec26 or qa/visual-ui-dec26-*. Review failures before treating results as evidence.

Local reproduction from repository root with prerequisites already available:
```
python visual-qa/prepare-web.py
node node_modules/vite/bin/vite.js build --config visual-qa/vite.config.mts
python visual-qa/check-built.py
python visual-qa/browser-test.py
```
Screenshots at synthetic desktop/phone dimensions are component-level proof, not device/native proof. Synthetic hardware values isolate manual economy sizing; they are not performance benchmarks.
