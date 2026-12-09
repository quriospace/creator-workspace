# Playwright operations

Automated browser tests run on GitHub-hosted runners using local Playwright/Chromium or fake browser contexts. Deployed Preview UI smoke tests also run from GitHub Actions using local Chromium. CI and Preview workflows must not create Cloudflare Browser Run sessions.

Cloudflare Browser Run is the sole managed browser execution provider and is reserved for live ChatGPT-driven browser sessions through the workspace MCP gateway. Reuse a session throughout a coherent task and explicitly close it when finished. Projects export optional browser bootstraps from their server module; MCP discovery lists the available scripts and their input schemas. Bootstrap scripts establish a starting state and are not tests.
