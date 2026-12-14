import { NextRequest, NextResponse } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminFirebase, AUTHOR_ID, BUCKET } from "@/lib/admin-firebase";
import { startAdminSession, validAdminSession, validPin } from "@/lib/admin-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const COOKIE = "registros_admin";
const MAX_MARKDOWN = 120_000;

function reply(data: object, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

function summary(id: string, article: FirebaseFirestore.DocumentData) {
  return { id, title: String(article.title ?? ""), state: String(article.state ?? "DRAFT"), pending: typeof article.pendingEdit?.markdown === "string",
    publishedDate: article.publishedDate?.toDate?.()?.toISOString?.() ?? null };
}

function owned(data: FirebaseFirestore.DocumentData | undefined) {
  return data?.author?.id === AUTHOR_ID;
}

function objectFromUrl(url: string, id: string) {
  try {
    const parsed = new URL(url);
    const prefix = "/v0/b/" + BUCKET + "/o/";
    if (parsed.origin !== "https://firebasestorage.googleapis.com" || !parsed.pathname.startsWith(prefix)) return null;
    const key = decodeURIComponent(parsed.pathname.slice(prefix.length));
    const parent = "articles/" + AUTHOR_ID + "/" + id + "/";
    const file = key.slice(parent.length);
    return key.startsWith(parent) && file.endsWith(".md") && !file.includes("/") ? key : null;
  } catch { return null; }
}

export async function POST(req: NextRequest) {
  if (process.env.BLOG_ADMIN_ENABLED !== "true") return reply({ error: "Administración no habilitada en este entorno." }, 503);
  const owner = process.env.BLOG_ADMIN_EMAIL?.trim().toLowerCase();
  const header = req.headers.get("authorization") ?? "";
  if (!owner || !header.startsWith("Bearer ")) return reply({ error: "Iniciá sesión con la cuenta autorizada." }, 401);
  try {
    const { auth, db, storage } = adminFirebase();
    const token = await auth.verifyIdToken(header.slice(7), true).catch(() => null);
    if (!token || !token.email_verified || token.email?.toLowerCase() !== owner ||
        token.firebase.sign_in_provider !== "google.com") {
      return reply({ error: "Esta cuenta no tiene acceso." }, 403);
    }
    const raw = await req.text();
    if (raw.length > MAX_MARKDOWN + 15_000) return reply({ error: "El texto es demasiado largo." }, 413);
    let body: Record<string, unknown>;
    try { const data = JSON.parse(raw); if (!data || typeof data !== "object" || Array.isArray(data)) throw Error(); body = data; }
    catch { return reply({ error: "Solicitud inválida." }, 400); }
    if (body.action === "login") {
      const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ").toLowerCase() : "";
      const pin = typeof body.pin === "string" ? body.pin : "";
      const expected = (process.env.BLOG_ADMIN_NAME ?? "").trim().toLowerCase();
      if (!expected) return reply({ error: "Administración no configurada." }, 503);
      const meter = db.collection("registros_admin_attempts").doc(token.uid);
      const now = Date.now();
      const allowed = await db.runTransaction(async (tx) => {
        const sample = (await tx.get(meter)).data();
        const same = typeof sample?.since === "number" && now - sample.since < 15 * 60_000;
        const count = same ? Number(sample?.count ?? 0) : 0;
        if (count >= 5) return false;
        tx.set(meter, { since: same ? sample?.since : now, count: count + 1 });
        return true;
      });
      if (!allowed) return reply({ error: "Demasiados intentos. Probá más tarde." }, 429);
      if (name !== expected || !validPin(pin)) return reply({ error: "Nombre o PIN incorrecto." }, 403);
      await meter.delete();
      const { value, age } = startAdminSession(token.uid);
      const res = reply({ ok: true });
      res.cookies.set(COOKIE, value, { httpOnly: true, sameSite: "strict", secure: true, path: "/api/admin", maxAge: age });
      return res;
    }
    if (body.action === "logout") {
      const res = reply({ ok: true });
      res.cookies.set(COOKIE, "", { httpOnly: true, sameSite: "strict", secure: true, path: "/api/admin", maxAge: 0 });
      return res;
    }
    if (!validAdminSession(req.cookies.get(COOKIE)?.value, token.uid)) {
      return reply({ error: "Ingresá tu nombre y PIN para continuar." }, 401);
    }
    const articles = db.collection("articles");
    if (body.action === "list") {
      const snap = await articles.where("author.id", "==", AUTHOR_ID).get();
      const result = snap.docs.map((d) => summary(d.id, d.data()));
      result.sort((a, b) => (b.publishedDate ?? "").localeCompare(a.publishedDate ?? ""));
      return reply({ articles: result });
    }
    const id = typeof body.id === "string" ? body.id : "";
    if ((id && !/^[A-Za-z0-9_-]{1,128}$/.test(id)) || (!id && body.action !== "save")) {
      return reply({ error: "Identificador inválido." }, 400);
    }
    const doc = id ? articles.doc(id) : articles.doc();
    if (body.action === "read") {
      const article = (await doc.get()).data();
      if (!article || !owned(article)) return reply({ error: "Artículo no encontrado." }, 404);
      let markdown = (article.pendingEdit?.markdown ?? article.contentMarkdown) as string | undefined;
      if (typeof markdown !== "string") {
        const path = objectFromUrl(article.contentFile?.url ?? "", doc.id);
        if (!path) return reply({ error: "No pude confirmar dónde está el texto original." }, 409);
        const file = storage.bucket().file(path);
        const [meta] = await file.getMetadata();
        if (Number(meta.size ?? 0) > MAX_MARKDOWN) return reply({ error: "El texto original supera el límite." }, 413);
        const [bytes] = await file.download();
        markdown = bytes.toString("utf8");
      }
      return reply({ article: { ...summary(doc.id, article), title: article.pendingEdit?.title ?? article.title, markdown } });
    }
    if (!["save","publish","hide","delete"].includes(String(body.action))) return reply({ error: "Acción inválida." }, 400);
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const markdown = typeof body.markdown === "string" ? body.markdown : "";
    if (body.action === "save" && (!title || title.length > 180 || !markdown.trim() || markdown.length > MAX_MARKDOWN)) {
      return reply({ error: "Agregá un título y un texto válidos." }, 400);
    }
    const saved = await db.runTransaction(async (tx) => {
      const stored = id ? (await tx.get(doc)).data() : undefined;
      if (id && (!stored || !owned(stored) || stored.state === "DELETE")) return false;
      if (body.action === "save") {
        if (id && stored?.state === "PUBLISHED") tx.update(doc, { pendingEdit: { title, markdown } });
        else if (id) tx.update(doc, { title, contentMarkdown: markdown, pendingEdit: FieldValue.delete(), editedDates: FieldValue.arrayUnion(Timestamp.now()) });
        else tx.create(doc, { title, contentMarkdown: markdown, state: "DRAFT", author: { id: AUTHOR_ID, alias: "Zero" },
          publishedDate: Timestamp.now(), editedDates: [] });
      } else {
        const state = body.action === "publish" ? "PUBLISHED" : body.action === "hide" ? "DRAFT" : "DELETE";
        const pending = stored?.pendingEdit;
        const change = body.action === "publish" && typeof pending?.title === "string" && typeof pending?.markdown === "string"
          ? { title: pending.title, contentMarkdown: pending.markdown, pendingEdit: FieldValue.delete(),
              editedDates: FieldValue.arrayUnion(Timestamp.now()) }
          : {};
        tx.update(doc, { ...change, state, updatedAt: FieldValue.serverTimestamp() });
      }
      return true;
    });
    return saved ? reply({ id: doc.id }) : reply({ error: "Artículo no encontrado o eliminado." }, 404);
  } catch {
    return reply({ error: "No pude completar la operación en Firebase." }, 503);
  }
}
