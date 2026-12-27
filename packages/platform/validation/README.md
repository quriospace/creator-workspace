# Platform validation

This package is the platform's validation entry point. It owns validation planning, check selection, execution coordination and aggregate reporting. Registry supplies discovered package and application records. Build and testing packages remain execution adapters; deployment and migration workflows invoke validation at explicit lifecycle boundaries.

The package exposes:
- `createValidationPlan` and `runValidation` for package, application and workspace scopes.
- `runLocalValidation` and `runLiveValidation` for compatibility operations routed through the validation boundary.
- `runValidationStage` for pre/post operational workflow validation.

Live validation requires an explicit supported profile and an HTTPS URL supplied by the deployment result or caller. A dry-run deployment does not invoke post-deployment live validation.
