"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { browserSessionPersistence, getAuth, GoogleAuthProvider, onAuthStateChanged, setPersistence, signInWithPopup, signOut, User } from "firebase/auth";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { firebase } from "@/firebase";
import styles from "./admin.module.css";

type Entry = { id: string; title: string; state: string; pending?: boolean; publishedDate?: string | null };
type Editing = Entry & { markdown: string };
const blank: Editing = { id: "", title: "", markdown: "", state: "DRAFT" };

export default function AdminPage() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [current, setCurrent] = useState<Editing | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [remove, setRemove] = useState(false);

  useEffect(() => onAuthStateChanged(getAuth(firebase), (account) => { setUser(account); setLoading(false); }), []);

  const request = useCallback(async (action: string, fields: Record<string, unknown> = {}) => {
    if (!user) throw new Error("Iniciá sesión de nuevo.");
    const response = await fetch("/api/admin", {
      method: "POST", cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + await user.getIdToken() },
      body: JSON.stringify({ ...fields, action }),
    });
    const body = await response.json();
    if (!response.ok) {
      if (response.status === 401) setUnlocked(false);
      throw new Error(body.error || "No se pudo completar.");
    }
    return body;
  }, [user]);
  const refresh = useCallback(async () => setEntries((await request("list")).articles), [request]);
  const work = async (task: () => Promise<void>) => {
    setBusy(true); setError(""); setNotice("");
    try { await task(); } catch (err) { setError(err instanceof Error ? err.message : "Ocurrió un error."); }
    finally { setBusy(false); }
  };

  function login(e: FormEvent) {
    e.preventDefault();
    void work(async () => {
      try { await request("login", { name, pin }); setUnlocked(true); await refresh(); }
      finally { setPin(""); }
    });
  }
  async function select(entry: Entry) {
    if (dirty && !window.confirm("¿Descartar los cambios sin guardar?")) return;
    await work(async () => {
      setCurrent((await request("read", { id: entry.id })).article);
      setDirty(false); setPreview(false); setRemove(false);
    });
  }
  function begin() {
    if (dirty && !window.confirm("¿Descartar los cambios sin guardar?")) return;
    setCurrent(blank); setDirty(false); setPreview(false); setRemove(false);
  }
  function save(e: FormEvent) {
    e.preventDefault();
    if (!current) return;
    void work(async () => {
      const { id } = await request("save", { id: current.id, title: current.title, markdown: current.markdown });
      setCurrent((await request("read", { id })).article);
      setDirty(false); setPreview(true); await refresh();
      setNotice(current.state === "PUBLISHED" ? "Cambios guardados. Revisá el preview antes de publicarlos." : "Borrador guardado.");
    });
  }
  function change(action: "publish" | "hide" | "delete") {
    if (!current?.id || dirty) return;
    void work(async () => {
      await request(action, { id: current.id });
      if (action === "delete") { setCurrent(null); setRemove(false); setNotice("Artículo eliminado de la lista y del blog."); }
      else { setCurrent((await request("read", { id: current.id })).article); setNotice(action === "publish" ? "Publicado." : "Oculto del blog."); }
      await refresh();
    });
  }

  return <main className={styles.page}>
    <header className={styles.header}><div><p>Ø Registros</p><h1>Administración</h1></div>
      {user && <button type="button" onClick={() => void work(async () => { try { await request("logout"); } finally {
        await signOut(getAuth(firebase)); setUnlocked(false); setEntries([]); setCurrent(null); setPin(""); setName(""); setDirty(false);
      } })}>Cerrar sesión</button>}</header>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {notice && <p role="status" className={styles.notice}>{notice}</p>}
    {loading ? <p>Comprobando acceso…</p> : !user ? <section className={styles.login}>
      <h2>Acceso privado</h2><p>Ingresá con tu cuenta de Google para continuar.</p>
      <button type="button" disabled={busy} onClick={() => void work(async () => {
        const auth = getAuth(firebase); await setPersistence(auth, browserSessionPersistence);
        const provider = new GoogleAuthProvider(); provider.setCustomParameters({ prompt: "select_account" });
        await signInWithPopup(auth, provider);
      })}>Continuar con Google</button>
    </section> : !unlocked ? <form className={styles.login} onSubmit={login}>
      <h2>Confirmá tu acceso</h2>
      <label>Nombre y apellido<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required /></label>
      <label>PIN<input value={pin} onChange={(e) => setPin(e.target.value)} type="password" inputMode="numeric" autoComplete="off" required /></label>
      <button disabled={busy}>Entrar</button>
    </form> : <div className={styles.grid}>
      <aside><button type="button" onClick={begin}>Nuevo artículo</button>
        <h2>Artículos</h2>
        <ul className={styles.entries}>{entries.filter((x) => x.state !== "DELETE").map((entry) =>
          <li key={entry.id}><button type="button" aria-current={current?.id === entry.id} disabled={busy} onClick={() => void select(entry)}>
            {entry.title}<small>{entry.state === "PUBLISHED" ? "Publicado" : "Oculto"}{entry.pending ? " · Cambios sin publicar" : ""}</small>
          </button></li>)}</ul>
      </aside>
      {current ? <section>
        <form onSubmit={save}>
          <label>Título<input maxLength={180} required value={current.title} onChange={(e) => { setCurrent({ ...current, title: e.target.value }); setDirty(true); }} /></label>
          <div className={styles.actions}>
            <button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}>Editar</button>
            <button type="button" aria-pressed={preview} onClick={() => setPreview(true)}>Vista previa</button>
          </div>
          {preview ? <article className={styles.preview}><h2>{current.title || "Sin título"}</h2><ReactMarkdown remarkPlugins={[remarkGfm]}>{current.markdown}</ReactMarkdown></article>
            : <label>Texto (Markdown)<textarea rows={18} maxLength={120000} required value={current.markdown} onChange={(e) => { setCurrent({ ...current, markdown: e.target.value }); setDirty(true); }} /></label>}
          <button disabled={busy || !dirty}>Guardar borrador</button>
        </form>
        {current.id && <div className={styles.actions}>
          <button type="button" role="switch" aria-checked={current.state === "PUBLISHED"} disabled={busy || dirty || (!preview && current.state !== "PUBLISHED")}
            onClick={() => change(current.state === "PUBLISHED" ? "hide" : "publish")}>
            {current.state === "PUBLISHED" ? "Publicado: ocultar" : "Oculto: publicar"}</button>
          {current.pending && <button type="button" disabled={busy || dirty || !preview} onClick={() => change("publish")}>Publicar cambios</button>}
          <button type="button" disabled={busy || dirty} onClick={() => setRemove(true)}>Eliminar…</button>
          {remove && <div role="alert">¿Eliminar este artículo del blog? <button type="button" disabled={busy} onClick={() => change("delete")}>Confirmar eliminación</button> <button type="button" onClick={() => setRemove(false)}>Cancelar</button></div>}
        </div>}
      </section> : <p>Elegí un artículo o creá uno nuevo.</p>}
    </div>}
  </main>;
}
