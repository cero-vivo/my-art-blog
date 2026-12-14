import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/firebase";
import { AUTHOR_ID } from "@/lib/blog-identity";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const cursor = req.nextUrl.searchParams.get("cursorId");
  if (cursor && !/^[A-Za-z0-9_-]{1,128}$/.test(cursor)) return NextResponse.json([], { status: 400 });
  try {
    // The public Firestore rule requires this filter. Sort this small catalog
    // here so there is no composite ordered index to provision before cutover.
    const snap = await getDocs(query(collection(db, "articles"), where("state", "==", "PUBLISHED")));
    const visible = snap.docs.filter((d) => d.data().author?.id === AUTHOR_ID).map((d) => {
      const a = d.data();
      return { id: d.id, title: a.title, contentFile: a.contentFile,
        contentMarkdown: typeof a.contentMarkdown === "string" ? a.contentMarkdown : undefined,
        publishedDate: a.publishedDate?.toDate?.() ?? new Date(0),
        editedDates: a.editedDates, state: a.state, main_photo_url: a.main_photo_url };
    });
    visible.sort((a, b) => b.publishedDate.getTime() - a.publishedDate.getTime() || a.id.localeCompare(b.id));
    const index = cursor ? visible.findIndex((x) => x.id === cursor) : -1;
    if (cursor && index === -1) return NextResponse.json([]);
    return NextResponse.json(visible.slice(index + 1, index + 9));
  } catch {
    return NextResponse.json({ error: "No se pudieron cargar los artículos." }, { status: 503 });
  }
}
