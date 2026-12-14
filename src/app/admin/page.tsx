"use client";

import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { browserSessionPersistence, getAuth, GoogleAuthProvider, onAuthStateChanged, setPersistence, signInWithPopup, signOut, User } from "firebase/auth";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { firebase } from "@/firebase";
import { canAdmin, changeArticle, listArticles, readArticle, saveDraft, type Editing, type Entry } from "@/lib/blog-admin";
import { ADMIN_ENABLED } from "@/lib/blog-identity";
import { prepareCover } from "@/lib/blog-cover";
import { resolveBlogImage } from "@/utils/blog-images";
import styles from "./admin.module.css";

const blank: Editing = { id: "", title: "", markdown: "", state: "DRAFT" };

export default function AdminPage() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [current, setCurrent] = useState<Editing | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [remove, setRemove] = useState(false);

  useEffect(() => onAuthStateChanged(getAuth(firebase), (account) => {
    setUser(account); setUnlocked(false); setEntries([]); setCurrent(null); setLoading(false);
  }), []);
  useEffect(() => {
    let active = true;
    if (user && ADMIN_ENABLED) {
      void (async () => {
        try {
          if (!await canAdmin(user)) {
            if (active) setError("Esta cuenta de Google no tiene acceso.");
            return;
          }
          const articles = await listArticles();
          if (active) { setError(""); setEntries(articles); setUnlocked(true); }
        } catch {
          if (active) setError("No pude comprobar el acceso en Firebase.");
        }
      })();
    }
    return () => { active = false; };
  }, [user]);
  const refresh = async () => setEntries(await listArticles());
  const work = async (task: () => Promise<void>) => {
    setBusy(true); setError(""); setNotice("");
    try { await task(); } catch (err) { setError(err instanceof Error ? err.message : "Ocurrió un error."); }
    finally { setBusy(false); }
  };

  async function select(entry: Entry) {
    if (dirty && !window.confirm("¿Descartar los cambios sin guardar?")) return;
    await work(async () => {
      setCurrent(await readArticle(entry.id));
      setDirty(false); setPreview(false); setRemove(false);
    });
  }
  function begin() {
    if (dirty && !window.confirm("¿Descartar los cambios sin guardar?")) return;
    setCurrent(blank); setDirty(false); setPreview(false); setRemove(false);
  }
  function pickCover(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !current) return;
    const target = current.id;
    void work(async () => {
      const coverData = await prepareCover(file);
      setCurrent((value) => value?.id === target ? { ...value, coverData } : value);
      setDirty(true);
    });
  }
  function save(e: FormEvent) {
    e.preventDefault();
    if (!current) return;
    void work(async () => {
      const id = await saveDraft(current.id, current.title, current.markdown, current.coverData);
      setCurrent(await readArticle(id));
      setDirty(false); setPreview(true); await refresh();
      setNotice(current.state === "PUBLISHED" ? "Cambios guardados. Revisá el preview antes de publicarlos." : "Borrador guardado.");
    });
  }
  function change(action: "publish" | "hide" | "delete") {
    if (!current?.id || dirty) return;
    void work(async () => {
      await changeArticle(current.id, action);
      if (action === "delete") { setCurrent(null); setRemove(false); setNotice("Artículo eliminado de la lista y del blog."); }
      else { setCurrent(await readArticle(current.id)); setNotice(action === "publish" ? "Publicado." : "Oculto del blog."); }
      await refresh();
    });
  }

  return <main className={styles.page}>
    <header className={styles.header}><div><p>Ø Registros</p><h1>Administración</h1></div>
      {user && <button type="button" onClick={() => void work(async () => {
        await signOut(getAuth(firebase)); setDirty(false); setRemove(false); setPreview(false);
      })}>Cerrar sesión</button>}</header>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {notice && <p role="status" className={styles.notice}>{notice}</p>}
    {!ADMIN_ENABLED ? <p>Administración deshabilitada en este entorno.</p> : loading ? <p>Comprobando acceso…</p> : !user ? <section className={styles.login}>
      <h2>Acceso privado</h2><p>Ingresá con tu cuenta de Google para continuar.</p>
      <button type="button" disabled={busy} onClick={() => void work(async () => {
        const auth = getAuth(firebase); await setPersistence(auth, browserSessionPersistence);
        const provider = new GoogleAuthProvider(); provider.setCustomParameters({ prompt: "select_account" });
        await signInWithPopup(auth, provider);
      })}>Continuar con Google</button>
    </section> : !unlocked ? <p>Comprobando permisos de administración…</p> : <div className={styles.grid}>
      <aside><button type="button" disabled={busy} onClick={begin}>Nuevo artículo</button>
        <h2>Artículos</h2>
        <ul className={styles.entries}>{entries.filter((x) => x.state !== "DELETE").map((entry) =>
          <li key={entry.id}><button type="button" aria-current={current?.id === entry.id} disabled={busy} onClick={() => void select(entry)}>
            {entry.title}<small>{entry.state === "PUBLISHED" ? "Publicado" : "Oculto"}{entry.pending ? " · Cambios sin publicar" : ""}</small>
          </button></li>)}</ul>
      </aside>
      {current ? <section>
        <form onSubmit={save}>
          <label>Título<input maxLength={180} required value={current.title} onChange={(e) => { setCurrent({ ...current, title: e.target.value }); setDirty(true); }} /></label>
          <section className={styles.coverField}>
            <label>Portada del artículo
              <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={pickCover} />
            </label>
            <p>JPG, PNG o WebP. Podés previsualizar la portada antes de publicar.</p>
            {(current.coverData || current.coverUrl) && (
              // Local draft image or an already optimized public cover.
              // eslint-disable-next-line @next/next/no-img-element
              <img className={styles.coverThumb} src={current.coverData || resolveBlogImage(current.coverUrl)}
                alt={current.coverData ? "Portada por publicar" : "Portada actual"} />
            )}
            {current.coverData && <button type="button" disabled={busy} onClick={() => {
              setCurrent({ ...current, coverData: undefined }); setDirty(true);
            }}>Descartar cambio de portada</button>}
          </section>
          <div className={styles.actions}>
            <button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}>Editar</button>
            <button type="button" aria-pressed={preview} onClick={() => setPreview(true)}>Vista previa</button>
          </div>
          {preview ? <article className={styles.preview}><h2>{current.title || "Sin título"}</h2>
            {(current.coverData || current.coverUrl) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className={styles.previewCover} src={current.coverData || resolveBlogImage(current.coverUrl)} alt="Portada en vista previa" />
            )}
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{current.markdown}</ReactMarkdown></article>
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
