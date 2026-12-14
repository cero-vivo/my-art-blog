"use client";

import { collection, doc, getDoc, getDocFromServer, getDocs, query, runTransaction, Timestamp, where } from "firebase/firestore";
import { getIdTokenResult, User } from "firebase/auth";
import { getStorage, ref as objectRef, uploadBytes } from "firebase/storage";
import { db, firebase } from "@/firebase";
import { coverBytes, coverFilename } from "./blog-cover";
import { ADMIN_ENABLED, ADMIN_UID, AUTHOR_ID, BUCKET } from "./blog-identity";

export async function canAdmin(user: User) {
  if (!ADMIN_ENABLED || !ADMIN_UID || user.uid !== ADMIN_UID || !user.emailVerified) return false;
  const { signInProvider } = await getIdTokenResult(user);
  return signInProvider === "google.com";
}

export type Entry = { id: string; title: string; state: string; pending?: boolean; publishedDate?: string | null };
export type Editing = Entry & { markdown: string; coverUrl?: string; coverData?: string };
const MAX = 120_000;
const articles = () => collection(db, "articles");
const drafts = () => collection(db, "registros_admin_drafts");
function validId(id: string) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new Error("Artículo inválido.");
}
function summary(id: string, value: Record<string, any>, hasDraft: boolean): Entry {
  return { id, title: String(value.title ?? ""), state: String(value.state ?? "DRAFT"), pending: hasDraft,
    publishedDate: value.publishedDate?.toDate?.()?.toISOString?.() ?? null };
}
function matchOwner(value: Record<string, any> | undefined) {
  return value?.author?.id === AUTHOR_ID;
}

export async function listArticles(): Promise<Entry[]> {
  const [published, staged] = await Promise.all([
    getDocs(query(articles(), where("author.id", "==", AUTHOR_ID))),
    getDocs(drafts()),
  ]);
  const map = new Map<string, Entry>();
  for (const row of published.docs) map.set(row.id, summary(row.id, row.data(), false));
  for (const row of staged.docs) {
    const before = map.get(row.id);
    if (before?.state === "DELETE") continue;
    map.set(row.id, { ...(before ?? summary(row.id, row.data(), false)), title: row.data().title, pending: true });
  }
  return Array.from(map.values()).filter((x) => x.state !== "DELETE").sort((a, b) => (b.publishedDate ?? "").localeCompare(a.publishedDate ?? ""));
}

function legacyUrl(value: string, id: string) {
  try {
    const url = new URL(value);
    const prefix = "/v0/b/" + BUCKET + "/o/";
    if (url.origin !== "https://firebasestorage.googleapis.com" || !url.pathname.startsWith(prefix)) return null;
    const key = decodeURIComponent(url.pathname.slice(prefix.length));
    const dir = "articles/" + AUTHOR_ID + "/" + id + "/";
    const name = key.slice(dir.length);
    return key.startsWith(dir) && name.endsWith(".md") && !name.includes("/") ? url.href : null;
  } catch { return null; }
}

export async function readArticle(id: string): Promise<Editing> {
  validId(id);
  const [live, draft] = await Promise.all([getDoc(doc(articles(), id)), getDoc(doc(drafts(), id))]);
  const item = live.data();
  const staged = draft.data();
  if ((item && !matchOwner(item)) || item?.state === "DELETE" || (!item && !staged)) throw new Error("Artículo no encontrado.");
  if (staged) return { ...summary(id, item ?? staged, true), title: staged.title, markdown: staged.markdown,
    coverUrl: item?.main_photo_url, coverData: typeof staged.coverData === "string" ? staged.coverData : undefined };
  if (!item) throw new Error("Artículo no encontrado.");
  let markdown = item.contentMarkdown;
  if (typeof markdown !== "string") {
    const url = legacyUrl(item.contentFile?.url ?? "", id);
    if (!url) throw new Error("No pude confirmar la ubicación del texto original.");
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error("No pude cargar el texto original.");
    markdown = await response.text();
  }
  return { ...summary(id, item, false), markdown, coverUrl: item.main_photo_url };
}

export async function saveDraft(id: string, title: string, markdown: string, coverData = "") {
  if (id) validId(id);
  const titleClean = title.trim();
  if (!titleClean || titleClean.length > 180 || !markdown.trim() || markdown.length > MAX) {
    throw new Error("Agregá un título y un texto válidos.");
  }
  if (coverData) coverBytes(coverData);
  if (new TextEncoder().encode(markdown).length + coverData.length > 900_000) throw new Error("El borrador supera el tamaño permitido.");
  const ref = id ? doc(drafts(), id) : doc(drafts());
  await runTransaction(db, async (tx) => {
    const live = (await tx.get(doc(articles(), ref.id))).data();
    if (live && (!matchOwner(live) || live.state === "DELETE")) throw new Error("Artículo no disponible.");
    tx.set(ref, { title: titleClean, markdown, ...(coverData ? { coverData } : {}), updatedAt: Timestamp.now() });
  });
  return ref.id;
}

export async function changeArticle(id: string, action: "publish" | "hide" | "delete") {
  validId(id);
  const liveRef = doc(articles(), id);
  const draftRef = doc(drafts(), id);
  const savedCover = action === "publish" ? (await getDocFromServer(draftRef)).data()?.coverData ?? "" : "";
  let nextCover: string | undefined;
  if (savedCover) {
    const bytes = coverBytes(savedCover);
    const path = "articles/" + AUTHOR_ID + "/" + id + "/" + await coverFilename(bytes);
    await uploadBytes(objectRef(getStorage(firebase), path), bytes, {
      contentType: "image/webp", cacheControl: "public,max-age=31536000,immutable",
    });
    nextCover = "https://firebasestorage.googleapis.com/v0/b/" + BUCKET + "/o/" +
      encodeURIComponent(path) + "?alt=media";
  }
  await runTransaction(db, async (tx) => {
    const before = (await tx.get(liveRef)).data();
    const staged = (await tx.get(draftRef)).data();
    if ((before && (!matchOwner(before) || before.state === "DELETE")) || (!before && !staged)) throw new Error("Artículo no disponible.");
    if (action === "publish") {
      if ((staged?.coverData ?? "") !== savedCover) throw new Error("La portada cambió en otra pestaña. Abrí el artículo de nuevo.");
      const fromDraft = staged ? { title: staged.title, contentMarkdown: staged.markdown,
        ...(nextCover ? { main_photo_url: nextCover } : {}) } : {};
      if (before) tx.update(liveRef, { ...fromDraft, state: "PUBLISHED" });
      else tx.set(liveRef, { ...fromDraft, author: { id: AUTHOR_ID, alias: "Zero" }, publishedDate: Timestamp.now(), state: "PUBLISHED" });
      if (staged) tx.delete(draftRef);
    } else if (action === "hide") {
      if (before) tx.update(liveRef, { state: "DRAFT" });
    } else {
      if (before) tx.update(liveRef, { state: "DELETE" });
      if (staged) tx.delete(draftRef);
    }
  });
}
