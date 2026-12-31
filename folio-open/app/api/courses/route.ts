import { getDb } from "../../../db";
import { courses } from "../../../db/schema";
import { validQuiz, type Quiz } from "../../study";
import { and, desc, eq } from "drizzle-orm";
export const dynamic = "force-dynamic";
function reply(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
const bad = () =>
  reply({ error: "Check the title and YouTube lesson links." }, 400);
const valid = (s: unknown, n: number) =>
  typeof s === "string" && s.trim() && s.length <= n;
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("video");
  if (id && /^[\w-]{11}$/.test(id)) {
    try {
      let res = await fetch(
        "https://www.youtube.com/oembed?format=json&url=" +
          encodeURIComponent("https://www.youtube.com/watch?v=" + id),
        { signal: AbortSignal.timeout(4500) },
      );
      if (res.ok)
        return reply({
          title: ((await res.json()) as { title: string }).title,
        });
    } catch {}
    return reply({});
  }
  const list = await getDb()
    .select({
      id: courses.id,
      title: courses.title,
      author: courses.author,
      lessons: courses.lessons,
    })
    .from(courses)
    .orderBy(desc(courses.created));
  return reply(list.map((c) => ({ ...c, lessons: JSON.parse(c.lessons) })));
}
async function digest(s: string) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
  ).join("-");
}
export async function POST(req: Request) {
  if (req.headers.get("x-folio") !== "publish") return bad();
  const raw = await req.text();
  if (raw.length > 500000) return bad();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return bad();
  }
  if (!data || !valid(data.key, 100) || data.key.length < 32) return bad();
  const secret = await digest(data.key),
    db = getDb();
  if (data.remove) {
    const removed = await db
      .delete(courses)
      .where(and(eq(courses.id, data.remove), eq(courses.secret, secret)))
      .returning({ id: courses.id });
    return removed.length
      ? reply({ ok: true })
      : reply({ error: "This browser cannot remove that course." }, 403);
  }
  if (
    !valid(data.title, 120) ||
    !valid(data.author, 60) ||
    !Array.isArray(data.lessons) ||
    !data.lessons.length
  )
    return bad();
  const lessons = [];
  for (const l of data.lessons) {
    if (
      !l ||
      typeof l.video !== "string" ||
      !/^([\w-]{11}|list:[\w-]{10,100})$/.test(l.video) ||
      !valid(l.title, 200) ||
      typeof l.body !== "string" ||
      l.body.length > 10000 ||
      !Number.isSafeInteger(l.start) ||
      l.start < 0
    )
      return bad();
    if (
      l.end !== undefined &&
      (!Number.isSafeInteger(l.end) || l.end <= l.start)
    )
      return bad();
    if (
      l.quiz !== undefined &&
      (!Array.isArray(l.quiz) ||
        l.quiz.length > 10 ||
        !l.quiz.every(
          (q: Quiz) =>
            validQuiz(q) &&
            (q.at === undefined ||
              (Number.isSafeInteger(q.at) &&
                q.at >= l.start &&
                (!l.end || q.at < l.end))),
        ))
    )
      return bad();
    if (
      l.notes !== undefined &&
      (!Array.isArray(l.notes) ||
        l.notes.length > 6 ||
        !l.notes.every(
          (n: { at: number; text: string }) =>
            n &&
            Number.isSafeInteger(n.at) &&
            n.at >= l.start &&
            (!l.end || n.at < l.end) &&
            valid(n.text, 950),
        ))
    )
      return bad();
    if (
      l.quiz?.length &&
      !l.quiz.every((q: Quiz) =>
        l.notes?.some(
          (n: { at: number; text: string }) =>
            n.at === q.at && n.text === q.why,
        ),
      )
    )
      return bad();
    lessons.push({
      notes: l.notes?.map((n: { at: number; text: string }) => ({
        at: n.at,
        text: n.text,
      })),
      end: l.end,
      quiz: l.quiz?.map((q: Quiz) => ({
        prompt: q.prompt,
        answer: q.answer,
        options: q.options,
        why: q.why,
        at: q.at,
      })),

      basis: typeof l.basis === "string" ? l.basis.slice(0, 120) : undefined,
      video: l.video,
      title: l.title,
      body: l.body,
      start: l.start,
    });
  }
  if (data.replace) {
    const edited = await db
      .update(courses)
      .set({ lessons: JSON.stringify(lessons) })
      .where(and(eq(courses.id, data.replace), eq(courses.secret, secret)))
      .returning({ id: courses.id });
    return edited.length
      ? reply(edited[0])
      : reply({ error: "Owner browser required" }, 403);
  }
  const id = crypto.randomUUID();
  await db.insert(courses).values({
    id,
    secret,
    title: data.title,
    author: data.author,
    lessons: JSON.stringify(lessons),
    created: Date.now(),
  });
  return reply({ id });
}
