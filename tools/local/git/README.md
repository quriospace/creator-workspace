# Local Git tooling

These scripts are maintainer utilities run from a local checkout. They are tracked for contributor reuse, but are not imported by the Creator Workspace Kit, included in application packages, or used by deployment workflows.

## Apply selected changes from a pull request

Run `apply-pr-changes.sh` from any directory inside the repository:

```sh
tools/local/git/apply-pr-changes.sh <PR_NUMBER> [START_COMMIT] [OPTIONS]
```

The script fetches the pull request head, selects changed files (optionally filtered by path or extension), copies those file snapshots onto the current branch, and creates **one local commit**. It does not replay the PR's original commits, preserve their authorship, or perform a native `git cherry-pick`.

The working tree must be clean. The script refuses to run on `main`, `master`, or the configured `DEFAULT_BRANCH` (defaults to `main`). Use `--dry-run` to inspect the selected files without changing the working tree or creating a commit.

The script requires Git and a local clone with an `origin` remote that exposes GitHub's `pull/<number>/head` ref.
