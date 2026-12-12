import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { backendConfigured, supabase, turnstileSiteKey } from "./lib/supabase";
import { createWorkspaceRecord, deleteWorkspaceRecord, joinEnabledDemoApp, listWorkspaceRecords, startAnonymousDemo, updateWorkspaceRecord, type WorkspaceRecord } from "./lib/workspace-data";
import { ai, AIError, type AITask, type AIStatus } from "@creator-workspace/ai";
type IdeaStatus = "new" | "in_progress" | "done";
type Idea = { title: string; description: string; status: IdeaStatus };
type IdeaRecord = WorkspaceRecord<Idea>;

declare global {
  interface Window {
    turnstile?: {
      render: (node: HTMLElement, options: { sitekey: string; callback: (token: string) => void; "expired-callback"?: () => void; "error-callback"?: () => void }) => string;
      remove: (id: string) => void;
      reset: (id?: string) => void;
    };
  }
}
const statusName: Record<IdeaStatus, string> = { new: "New", in_progress: "Growing", done: "Bloomed" };

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ideas, setIdeas] = useState<IdeaRecord[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [captcha, setCaptcha] = useState("");
  const [captchaReady, setCaptchaReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [aiStatus, setAiStatus] = useState<AIStatus | null>(null);
  const [aiStatusError, setAiStatusError] = useState("");
  const [aiTask, setAiTask] = useState<AITask>("explain");
  const [aiInput, setAiInput] = useState("");
  const [aiContext, setAiContext] = useState("");
  const [aiResponse, setAiResponse] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");

  const refresh = useCallback(async () => setIdeas(await listWorkspaceRecords<Idea>()), []);
  useEffect(() => {
    const controller = new AbortController();
    ai.status({ signal: controller.signal }).then(status => { setAiStatus(status); setAiStatusError(""); }).catch(() => { setAiStatus(null); setAiStatusError("AI availability could not be checked."); });
    return () => controller.abort();
  }, []);
  async function askAI(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!aiInput.trim() || !aiStatus?.available) return;
    setAiBusy(true); setAiError(""); setAiResponse("");
    try { setAiResponse(await ai.generate({ task: aiTask, input: aiInput.trim(), context: aiContext.trim() })); }
    catch (e) { setAiError(e instanceof AIError ? e.message : "The AI request could not be completed. Please try again."); }
    finally { setAiBusy(false); }
  }
  useEffect(() => {
    if (!turnstileSiteKey) return;
    let script = document.querySelector<HTMLScriptElement>('script[data-turnstile="true"]');
    if (window.turnstile) { setCaptchaReady(true); return; }
    if (!script) {
      script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true; script.defer = true; script.dataset.turnstile = "true";
      document.head.appendChild(script);
    }
    const loaded = () => setCaptchaReady(true);
    script.addEventListener("load", loaded);
    return () => script?.removeEventListener("load", loaded);
  }, []);
  useEffect(() => {
    if (!captchaReady || !window.turnstile || !turnstileSiteKey) return;
    const node = document.getElementById("turnstile-widget");
    if (!node) return;
    const id = window.turnstile.render(node, {
      sitekey: turnstileSiteKey,
      callback: token => setCaptcha(token),
      "expired-callback": () => setCaptcha(""),
      "error-callback": () => setCaptcha("")
    });
    return () => window.turnstile?.remove(id);
  }, [captchaReady]);
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (!supabase) return;
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (data.session) {
          await joinEnabledDemoApp();
          const rows = await listWorkspaceRecords<Idea>();
          if (active) { setSession(data.session); setIdeas(rows); }
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Could not restore the demo session.");
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, []);
  async function startDemo() {
    if (!supabase || !captcha) return;
    setBusy(true); setError("");
    try {
      const newSession = await startAnonymousDemo(captcha);
      if (!newSession) throw new Error("The demo session could not be started.");
      await joinEnabledDemoApp();
      setSession(newSession);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start the demo.");
      setCaptcha(""); window.turnstile?.reset();
    } finally { setBusy(false); }
  }
  async function addIdea(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!title.trim()) return;
    setBusy(true); setError("");
    try { await createWorkspaceRecord(crypto.randomUUID(), { title: title.trim(), description: description.trim(), status: "new" }); setTitle(""); setDescription(""); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not save the idea."); }
    finally { setBusy(false); }
  }
  async function setStatus(row: IdeaRecord, status: IdeaStatus) {
    setBusy(true); setError("");
    try { await updateWorkspaceRecord(row.id, { ...row.payload, status }); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not update the idea."); }
    finally { setBusy(false); }
  }
  async function saveEdit(row: IdeaRecord) {
    if (!editTitle.trim()) return;
    setBusy(true); setError("");
    try { await updateWorkspaceRecord(row.id, { ...row.payload, title: editTitle.trim(), description: editDescription.trim() }); setEditId(null); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not save changes."); }
    finally { setBusy(false); }
  }
  async function remove(row: IdeaRecord) {
    setBusy(true); setError("");
    try { await deleteWorkspaceRecord(row.id); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not remove the idea."); }
    finally { setBusy(false); }
  }
  const count = (status: IdeaStatus) => ideas.filter(item => item.payload.status === status).length;

  return <main className="shell">
    <header className="topbar"><a className="brand" href="./"><span className="brand-mark">✳</span> idea garden</a><div className="topbar-right"><span className="preview-check">PREVIEW BUILD</span><span className="privacy-pill">Your ideas stay yours</span></div></header>
    <section className="hero"><div><p className="eyebrow">A LITTLE SPACE TO GROW BIG THOUGHTS</p><h1>Every great thing<br/><em>starts as an idea.</em></h1><p className="hero-text">Plant a thought, give it room to grow, and watch what it becomes.</p></div><div className="hero-art" aria-hidden="true"><span className="sun"/><span className="stem"/><span className="leaf leaf-one"/><span className="leaf leaf-two"/><span className="flower">✿</span></div></section>
    {!backendConfigured ? <section className="setup panel"><span className="setup-icon">✧</span><h2>The garden is being prepared</h2><p>Connect this preview to the workspace Supabase development project and configure Turnstile to open a private demo garden.</p><p className="muted">No shared login is used. Your own temporary demo identity will be created when setup is complete.</p></section>
    : !session ? <section className="login panel"><p className="eyebrow">READY WHEN YOU ARE</p><h2>Open your own garden</h2><p>Start a private demo session. No email or password needed.</p>
      {turnstileSiteKey ? <div id="turnstile-widget" className="captcha-slot"/> : <p className="notice">Demo sign-in is paused until the workspace owner configures CAPTCHA protection.</p>}
      <button className="primary" onClick={startDemo} disabled={!captcha || busy || loading || !turnstileSiteKey}>{busy ? "Opening your garden…" : "Start my demo"}</button>
      <p className="fine-print">This temporary session is saved in this browser. Clearing browser data or losing the session means this garden cannot be recovered. Use made-up ideas only.</p>
    </section>
    : <>
      <section className="stats"><div><strong>{ideas.length}</strong><span>planted</span></div><div><strong>{count("in_progress")}</strong><span>growing</span></div><div><strong>{count("done")}</strong><span>bloomed</span></div></section>
      <section className="workspace">
        <aside className="workspace-sidebar">
          <form className="plant-form panel" onSubmit={addIdea}><p className="eyebrow">PLANT SOMETHING NEW</p><h2>What's on your mind?</h2><label htmlFor="idea-title">Idea title</label><input id="idea-title" value={title} onChange={e=>setTitle(e.target.value)} placeholder="A tiny robot that waters plants…" maxLength={90} required/><label htmlFor="idea-description">A little more about it <span>(optional)</span></label><textarea id="idea-description" value={description} onChange={e=>setDescription(e.target.value)} placeholder="What makes this idea interesting?" rows={3} maxLength={500}/><button className="primary" disabled={busy || !title.trim()}>＋ Plant this idea</button></form>
          <details className="ai-panel panel">
            <summary className="ai-summary">
              <span><strong>Study with AI</strong><small>Quick help with a topic</small></span>
              <span className={aiStatus?.available ? "ai-state ready" : "ai-state"}>{aiStatus?.available ? "Available" : aiStatus ? "Unavailable" : "Checking"}</span>
            </summary>
            <div className="ai-content">
              {!aiStatus?.available ? <p className="ai-note">{aiStatusError || (aiStatus ? "AI is disabled or its bindings are unavailable here. No request has been sent." : "Checking AI availability…")}</p> : <form className="ai-form" onSubmit={askAI}>
                <label htmlFor="ai-task">Help me</label><select id="ai-task" value={aiTask} onChange={e=>setAiTask(e.target.value as AITask)}><option value="explain">Explain a topic</option><option value="summarize">Summarize material</option><option value="practice">Create practice questions</option><option value="tutor">Tutor me</option></select>
                <label htmlFor="ai-input">Question or topic</label><textarea id="ai-input" value={aiInput} onChange={e=>setAiInput(e.target.value)} placeholder="For example: How do plants make food?" rows={3} maxLength={4000} required />
                <label htmlFor="ai-context">Study notes <span>(optional)</span></label><textarea id="ai-context" value={aiContext} onChange={e=>setAiContext(e.target.value)} placeholder="Paste a short excerpt" rows={2} maxLength={4000}/>
                <button className="primary" disabled={aiBusy || !aiInput.trim()}>{aiBusy ? "Thinking…" : "Ask AI"}</button>
              </form>}
              <p className="ai-disclaimer">Avoid personal information. Check important answers with your textbook or teacher.</p>
              {aiError&&<p className="error" role="alert">{aiError}</p>}{aiResponse&&<div className="ai-answer" aria-live="polite"><h3>Study response</h3><p>{aiResponse}</p></div>}
            </div>
          </details>
        </aside>
        <section className="idea-area"><div className="section-heading"><div><p className="eyebrow">YOUR COLLECTION</p><h2>Growing ideas</h2></div><span>{ideas.length} {ideas.length===1?"idea":"ideas"}</span></div>
          {loading ? <p className="empty panel">Loading your garden…</p> : ideas.length===0 ? <div className="empty panel"><span>✿</span><h3>Your garden is ready</h3><p>Plant your first idea and it will appear here.</p></div> : <div className="idea-list">{ideas.map(row=><article className="idea-card panel" key={row.id}>
            {editId===row.id ? <div className="edit-fields"><label htmlFor={"edit-title-"+row.id}>Title</label><input id={"edit-title-"+row.id} value={editTitle} onChange={e=>setEditTitle(e.target.value)} maxLength={90}/><label htmlFor={"edit-description-"+row.id}>Description</label><textarea id={"edit-description-"+row.id} value={editDescription} onChange={e=>setEditDescription(e.target.value)} rows={2} maxLength={500}/><div className="actions"><button className="small primary" onClick={()=>void saveEdit(row)} disabled={busy}>Save</button><button className="small ghost" onClick={()=>setEditId(null)}>Cancel</button></div></div>
            : <><div className="card-top"><span className={"status status-"+row.payload.status}>{statusName[row.payload.status]}</span><span className="card-date">{new Date(row.created_at).toLocaleDateString()}</span></div><h3>{row.payload.title}</h3>{row.payload.description&&<p>{row.payload.description}</p>}<div className="card-bottom"><label className="status-control">Stage<select aria-label={"Stage for "+row.payload.title} value={row.payload.status} onChange={e=>void setStatus(row,e.target.value as IdeaStatus)} disabled={busy}><option value="new">New</option><option value="in_progress">Growing</option><option value="done">Bloomed</option></select></label><div className="actions"><button className="text-button" onClick={()=>{setEditId(row.id);setEditTitle(row.payload.title);setEditDescription(row.payload.description);}}>Edit</button><button className="text-button delete" onClick={()=>void remove(row)}>Remove</button></div></div></>}
          </article>)}</div>}
        </section>
      </section>
    </>}
    {error&&<p className="error" role="alert">{error}</p>}
    <footer><span>Made for curious minds.</span><span>Private demo · One garden per visitor</span></footer>
  </main>;
}
