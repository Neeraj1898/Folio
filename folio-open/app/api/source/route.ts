export const dynamic = "force-dynamic";
const headers = {
  "User-Agent":
    "FolioStudy/1.0 (https://folio-open-courses-7k3.choiceanole22.chatgpt.site)",
};
async function read(url: string) {
  const res = await fetch(url, {
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw Error("Unavailable");
  return res.text();
}
function decode(s: string) {
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id || !/^[-\w]{11}$/.test(id))
    return Response.json({ error: "Invalid video." }, { status: 400 });
  const watch = "https://www.youtube.com/watch?v=" + id;
  let title = "",
    duration = 0;
  const chapters: { at: number; name: string }[] = [],
    cues: { at: number; text: string }[] = [];
  try {
    const page = await read(watch);
    duration = Number(page.match(/"lengthSeconds":"(\d+)"/)?.[1] || 0);
    title = decode(page.match(/<title>([^<]+)<\/title>/)?.[1] || "").replace(
      / - YouTube$/,
      "",
    );
    if (title === "YouTube" || !duration) title = "";
    for (const m of page.matchAll(
      /"chapterRenderer":\{"title":\{"simpleText":("(?:[^"\\]|\\.)*")\},"timeRangeStartMillis":(\d+)/g,
    )) {
      const at = Math.floor(Number(m[2]) / 1000);
      if (at < duration && !chapters.some((c) => c.at === at))
        chapters.push({ at, name: JSON.parse(m[1]) });
    }
    chapters.sort((a, b) => a.at - b.at);
    const tracks = JSON.parse(
      page.match(/"captionTracks":(\[.*?\])/)?.[1] || "[]",
    );
    const preferred = tracks.find(
      (t: { languageCode: string }) => t.languageCode === "en",
    );
    for (const track of new Set([preferred, tracks[0]])) {
      if (!track || cues.length) continue;
      const url = new URL(track.baseUrl);
      if (
        url.origin === "https://www.youtube.com" &&
        url.pathname === "/api/timedtext" &&
        url.searchParams.get("v") === id
      ) {
        const captions = await read(url.href).catch(() => "");
        if (captions.trim().startsWith("{")) {
          try {
            for (const event of JSON.parse(captions).events || []) {
              const at = Number(event.tStartMs) / 1000;
              const text = decode(
                (event.segs || [])
                  .map((s: { utf8?: string }) => s.utf8 || "")
                  .join(""),
              );
              if (text && Number.isFinite(at) && at >= 0)
                cues.push({ at, text });
            }
          } catch {}
        }
        for (const m of captions.matchAll(
          /<(?:text|p)\b[^>]*?\b(start|t)="([\d.]+)"[^>]*>([\s\S]*?)<\/(?:text|p)>/g,
        )) {
          const text = decode(m[3]),
            at = Number(m[2]) / (m[1] === "t" ? 1000 : 1);
          if (text && Number.isFinite(at)) cues.push({ at, text });
        }
      }
    }
  } catch {}
  if (!title)
    try {
      title = JSON.parse(
        await read(
          "https://www.youtube.com/oembed?format=json&url=" +
            encodeURIComponent(watch),
        ),
      ).title;
    } catch {}
  return Response.json(
    { title, duration, chapters, cues },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
