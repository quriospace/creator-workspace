# Platform validation

This package is the only validation policy and coordination entry point. It owns declaration parsing, conventional check inference, phase/tag selection, execution dispatch, check events and aggregate reporting.

Executors:
- `script`: runs a declared package.json script.
- `build`: invokes the platform build package for an application pre-check.
- `live`: invokes the platform testing adapter using the selected profile and deployed HTTPS URL.
- `contract`: records successful application contract validation already performed by registry/contracts discovery.

The conventional `scripts.test` is inferred as required `unit-tests`. Other declarations support `phase: "pre" | "post" | "both"` (default `pre`) and optional tags for selection.

Workflow orchestration calls this package at lifecycle boundaries. The testing package remains an executor adapter and does not own validation policy.
