import { collection, doc, getDoc, getDocs, limit, orderBy, query, startAfter, where } from "firebase/firestore";
import { db } from "@/firebase";
import { adminFirebase, AUTHOR_ID } from "@/lib/admin-firebase";
import { Article } from "@/types/types";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const PAGE = 8;
const SCAN = 32;

function project(id: string, value: FirebaseFirestore.DocumentData): Article | null {
  if (value.author?.id !== AUTHOR_ID || value.state !== "PUBLISHED") return null;
  return {
    id, title: value.title, contentFile: value.contentFile,
    contentMarkdown: typeof value.contentMarkdown === "string" ? value.contentMarkdown : undefined,
    publishedDate: value.publishedDate?.toDate?.() ?? new Date(0),
    editedDates: value.editedDates, state: value.state, main_photo_url: value.main_photo_url,
  };
}

async function clientPage(cursorId: string | null) {
  const articles = collection(db, "articles");
  const initial = cursorId ? await getDoc(doc(articles, cursorId)) : null;
  let cursor = initial?.exists() && initial.data().author?.id === AUTHOR_ID ? initial : null;
  const output: Article[] = [];
  while (output.length < PAGE) {
    const base = [where("author.id", "==", AUTHOR_ID), orderBy("publishedDate", "desc")];
    const batch = await getDocs(query(articles, ...base, ...(cursor ? [startAfter(cursor)] : []), limit(SCAN)));
    for (const d of batch.docs) {
      const article = project(d.id, d.data());
      if (article) output.push(article);
      if (output.length === PAGE) return output;
    }
    if (batch.size < SCAN) break;
    cursor = batch.docs[batch.docs.length - 1];
  }
  return output;
}

async function serverPage(cursorId: string | null) {
  const articles = adminFirebase().db.collection("articles");
  const initial = cursorId ? await articles.doc(cursorId).get() : null;
  let cursor = initial?.exists && initial.data()?.author?.id === AUTHOR_ID ? initial : null;
  const output: Article[] = [];
  while (output.length < PAGE) {
    const base = articles.where("author.id", "==", AUTHOR_ID).orderBy("publishedDate", "desc");
    const batch = await (cursor ? base.startAfter(cursor) : base).limit(SCAN).get();
    for (const d of batch.docs) {
      const article = project(d.id, d.data());
      if (article) output.push(article);
      if (output.length === PAGE) return output;
    }
    if (batch.size < SCAN) break;
    cursor = batch.docs[batch.docs.length - 1];
  }
  return output;
}

export async function GET(req: NextRequest) {
  const cursorId = req.nextUrl.searchParams.get("cursorId");
  if (cursorId && !/^[A-Za-z0-9_-]{1,128}$/.test(cursorId)) return NextResponse.json([], { status: 400 });
  try {
    const output = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON ? await serverPage(cursorId) : await clientPage(cursorId);
    return NextResponse.json(output);
  } catch {
    return NextResponse.json({ error: "No se pudieron cargar los artículos." }, { status: 503 });
  }
}
