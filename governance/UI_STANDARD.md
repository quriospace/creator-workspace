# UI framework standard

Deployable UI applications live under packages/apps and own their UI source, dependencies, build scripts and browser tests. React 19, TypeScript 5 and Vite 7 are the default for new interactive applications. Small/static pages may remain HTML/CSS/JS. Backend SDKs and capabilities are opt-in package dependencies.

Every app build emits a portable dist artifact. The platform consumes the artifact and declared Worker source; it does not compile app source or assemble a multi-project site. Browser variables are public. Secrets belong in Worker runtime bindings and must never be embedded in the artifact.
