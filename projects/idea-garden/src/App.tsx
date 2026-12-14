import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { backendConfigured, supabase, turnstileSiteKey } from "./lib/supabase";
import { createWorkspaceRecord, deleteWorkspaceRecord, joinEnabledDemoApp, listWorkspaceRecords, startAnonymousDemo, updateWorkspaceRecord, type WorkspaceRecord } from "./lib/workspace-data";
import { learningAssistant, LearningAssistantError, type LearningAssistantStatus } from "@creator-workspace/learning-assistant";
type IdeaStatus = "new" | "in_progress" | "done";
type Idea = { title: string; description: string; status: IdeaStatus };
type IdeaRecord = WorkspaceRecord<Idea>;
type ChatMessage = { id: string; role: "user" | "assistant"; content: string };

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
function conversationContext(messages: ChatMessage[]) {
  // Keep the most recent two turns: old assistant prose can otherwise accumulate
  // and make follow-up prompts less focused. The server still treats this as untrusted data.
  const transcript = messages.slice(-4).map(message => `${message.role === "user" ? "Learner" : "Assistant"}: ${message.content}`).join("\n\n");
  if (transcript.length <= 4000) return transcript;
  const prefix = "Earlier turns omitted. Recent conversation:\n";
  return prefix + transcript.slice(-(4000 - prefix.length));
}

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
  const [aiStatus, setAiStatus] = useState<LearningAssistantStatus | null>(null);
  const [aiStatusError, setAiStatusError] = useState("");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [aiInput, setAiInput] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const chatThreadRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => setIdeas(await listWorkspaceRecords<Idea>()), []);
  useEffect(() => {
    if (!session) { setAiStatus(null); setAiStatusError(""); return; }
    const controller = new AbortController();
    learningAssistant.status({ signal: controller.signal }).then(status => { setAiStatus(status); setAiStatusError(""); }).catch(() => { setAiStatus(null); setAiStatusError("AI availability could not be checked."); });
    return () => controller.abort();
  }, [session]);
  useEffect(() => {
    const thread = chatThreadRef.current;
    thread?.scrollTo({ top: thread.scrollHeight, behavior: "smooth" });
  }, [chatMessages, aiBusy]);
  async function askAI(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const prompt = aiInput.trim();
    if (!prompt || !aiStatus?.available || aiBusy) return;
    const previousMessages = chatMessages;
    const userMessage: ChatMessage = { id: crypto.randomUUID(), role: "user", content: prompt };
    setChatMessages([...previousMessages, userMessage]);
    setAiBusy(true); setAiError(""); setAiInput("");
    try {
      const response = await learningAssistant.generate({ task: "tutor", input: prompt, context: conversationContext(previousMessages) });
      setChatMessages(current => [...current, { id: crypto.randomUUID(), role: "assistant", content: response }]);
    } catch (e) {
      setChatMessages(current => current.filter(message => message.id !== userMessage.id));
      setAiInput(prompt);
      setAiError(e instanceof LearningAssistantError ? e.message : "The AI request could not be completed. Please try again.");
    } finally { setAiBusy(false); }
  }
  function startNewChat() { setChatMessages([]); setAiInput(""); setAiError(""); }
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
      <section className="ai-chat panel" aria-labelledby="ai-chat-heading">
        <header className="ai-chat-header">
          <div><p className="eyebrow">A CONVERSATION WITH AI</p><h2 id="ai-chat-heading">Ask AI</h2><p>Explore a topic, ask follow-up questions, and build on the conversation.</p></div>
          <div className="ai-chat-tools">
            <span className={aiStatus?.available ? "ai-state ready" : "ai-state"}>{aiStatus?.available ? "Available" : aiStatus ? "Unavailable" : "Checking"}</span>
            <button className="ghost" type="button" onClick={startNewChat} disabled={aiBusy || chatMessages.length===0}>New chat</button>
          </div>
        </header>
        {!aiStatus?.available ? <p className="ai-note">{aiStatusError || (aiStatus ? "AI is disabled or its bindings are unavailable here. No request has been sent." : "Checking AI availability…")}</p> : <>
          <div className="ai-chat-thread" ref={chatThreadRef} role="log" aria-label="AI conversation" aria-live="polite">
            {chatMessages.length===0 ? <div className="ai-welcome"><span>✦</span><h3>What would you like to explore?</h3><p>Ask a question, then keep going with follow-ups. Each reply builds on the recent conversation.</p><div className="ai-suggestions"><button type="button" onClick={()=>setAiInput("Explain Newton's third law with an everyday example.")}>Explain a concept</button><button type="button" onClick={()=>setAiInput("Help me understand how fractions work.")}>Break down a topic</button><button type="button" onClick={()=>setAiInput("Give me three practice questions about photosynthesis.")}>Try practice questions</button></div></div> : chatMessages.map(message => <article className={"ai-message "+message.role} key={message.id}><span className="ai-message-label">{message.role==="user" ? "You" : "AI"}</span><p>{message.content}</p></article>)}
            {aiBusy && <article className="ai-message assistant"><span className="ai-message-label">AI</span><p>Thinking…</p></article>}
          </div>
          <form className="ai-chat-composer" onSubmit={askAI}>
            <label className="sr-only" htmlFor="ai-input">Your message</label>
            <textarea id="ai-input" value={aiInput} onChange={e=>setAiInput(e.target.value)} placeholder="Ask a question or follow up…" rows={2} maxLength={4000} required disabled={aiBusy}/>
            <button className="primary" disabled={aiBusy || !aiInput.trim()}>{aiBusy ? "Thinking…" : "Send"}</button>
          </form>
          {aiError&&<p className="error ai-chat-error" role="alert">{aiError}</p>}
          <p className="ai-disclaimer">Avoid personal information. AI can make mistakes, so check important answers. This chat stays in this browser session; only recent turns are sent as context.</p>
        </>}
      </section>
      <section className="stats"><div><strong>{ideas.length}</strong><span>planted</span></div><div><strong>{count("in_progress")}</strong><span>growing</span></div><div><strong>{count("done")}</strong><span>bloomed</span></div></section>
      <section className="workspace">
        <aside className="workspace-sidebar">
          <form className="plant-form panel" onSubmit={addIdea}><p className="eyebrow">PLANT SOMETHING NEW</p><h2>What's on your mind?</h2><label htmlFor="idea-title">Idea title</label><input id="idea-title" value={title} onChange={e=>setTitle(e.target.value)} placeholder="A tiny robot that waters plants…" maxLength={90} required/><label htmlFor="idea-description">A little more about it <span>(optional)</span></label><textarea id="idea-description" value={description} onChange={e=>setDescription(e.target.value)} placeholder="What makes this idea interesting?" rows={3} maxLength={500}/><button className="primary" disabled={busy || !title.trim()}>＋ Plant this idea</button></form>

        </aside>
        <section className="idea-area"><div className="section-heading"><div><p className="eyebrow">YOUR COLLECTION</p><h2>Growing ideas</h2></div><span>{ideas.length} {ideas.length===1?"idea":"ideas"}</span></div>
          {loading ? <p className="empty panel">Loading your garden…</p> : ideas.length===0 ? <div className="empty panel"><span>✿</span><h3>Your garden is ready</h3><p>Plant your first idea and it will appear here.</p></div> : <div className="idea-list">{ideas.map(row=><article className="idea-card panel" key={row.id}>
            {editId===row.id ? <div className="edit-fields"><label htmlFor={"edit-title-"+row.id}>Title</label><input id={"edit-title-"+row.id} value={editTitle} onChange={e=>setEditTitle(e.target.value)} maxLength={90}/><label htmlFor={"edit-description-"+row.id}>Description</label><textarea id={"edit-description-"+row.id} value={editDescription} onChange={e=>setEditDescription(e.target.value)} rows={2} maxLength={500}/><div className="actions"><button className="small primary" onClick={()=>void saveEdit(row)} disabled={busy}>Save</button><button className="small ghost" onClick={()=>setEditId(null)}>Cancel</button></div></div>
            : <><div className="card-top"><span className={"status status-"+row.payload.status}>{statusName[row.payload.status]}</span><span className="card-date">{new Date(row.created_at).toLocaleDateString()}</span></div><h3>{row.payload.title}</h3>{row.payload.description&&<p>{row.payload.description}</p>}<div className="card-bottom"><label className="status-control">Stage<select aria-label={"Stage for "+row.payload.title} value={row.payload.status} onChange={e=>void setStatus(row,e.target.value as IdeaStatus)} disabled={busy}><option value="new">New</option><option value="in_progress">Growing</option><option value="done">Bloomed</option></select></label><div className="actions"><button className="text-button" onClick={()=>{setEditId(row.id);setEditTitle(row.payload.title);setEditDescription(row.payload.description);}}>Edit</button><button className="text-button delete" onClick={()=>void remove(row)}>Remove</button></div></div></> }
          </article>)}</div>}
        </section>
      </section>
    </>}
    {error&&<p className="error" role="alert">{error}</p>}
    <footer><span>Made for curious minds.</span><span>Private demo · One garden per visitor</span></footer>
  </main>;
}
