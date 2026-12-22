# Application Preview environment

Application Preview deployments use the Development GitHub Environment and Development resources. Production credentials, data and service bindings must never be reused in Development.

The Preview workflow builds and tests the exact prospective PR merge revision without deployment credentials. The deployment job rechecks the PR HEAD, base and merge revision, then deploys the inspected artifact using platform/provider/application code from that same authorized revision. Only the deployment step receives Development credentials. App-owned live tests run without deployment credentials.

The deployed Preview application receives its declared Development runtime bindings. Because PR-controlled application code executes in the Preview Worker with those bindings, Development credentials and backing resources must be isolated, least-privilege and safe for PR-controlled code. Use synthetic, disposable, non-sensitive data only.

Preview deployments are serialized. A newer deployment can replace the shared application Preview, so verify the source revision reported by the deployment before relying on the environment for manual testing. Production uses a separate protected GitHub Environment and separate resources.
