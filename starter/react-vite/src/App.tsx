export default function App() {
  return (
    <main className="page">
      <p className="eyebrow">CREATOR WORKSPACE · {{PROJECT_CATEGORY}}</p>
      <h1>{{PROJECT_TITLE}}</h1>
      <p className="intro">{{PROJECT_SUMMARY}}</p>
      <section className="panel" aria-live="polite">
        <h2>Your project is ready</h2>
        <p>Build your idea here. This starter uses React, TypeScript and Vite.</p>
      </section>
    </main>
  );
}
