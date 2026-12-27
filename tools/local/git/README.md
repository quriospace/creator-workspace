# Local Git helpers

These helpers are optional developer conveniences. They do not participate in CI, package validation or deployment. They operate on local Git state and must never rewrite shared history or force-push.

## Secret migration

`migrate-vars.sh` reads values from the configured environment file. Quote multiline values (single or double quotes) so embedded and trailing newlines are part of the value. The transfer helper passes the value directly to `gh` over stdin; it does not place secret contents in shell variables or command substitutions. Secret values are never printed.
