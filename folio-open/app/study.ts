export type Quiz = {
  prompt: string;
  options: string[];
  answer: string;
  why: string;
  at?: number;
};
export type Lesson = {
  title: string;
  body: string;
  video: string;
  start: number;
  end?: number;
  quiz?: Quiz[];
  basis?: string;
  notes?: Cue[];
};
export type Cue = { text: string; at: number };
export type Meta = {
  title: string;
  duration: number;
  chapters: { name: string; at: number }[];
  cues: Cue[];
};
export function clock(n: number) {
  return [Math.floor(n / 3600), Math.floor(n / 60) % 60, Math.floor(n % 60)]
    .map((x, i) => (i ? String(x).padStart(2, "0") : String(x)))
    .join(":")
    .replace(/^0:/, "");
}
export function seconds(s: string) {
  const parts = s.trim().split(":");
  if (!/^\d{1,6}(:[0-5]?\d){0,2}$/.test(s.trim())) return 0;
  return parts.reduce((n, x) => 60 * n + Number(x), 0);
}
export function transcript(raw: string) {
  const cues: Cue[] = [];
  let at: number | null = null,
    last = "",
    vtt = false;
  for (let line of raw.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    line = line.trim();
    if (!line || /^WEBVTT|^NOTE|^Kind:|^Language:|^\d+$/.test(line)) continue;
    const m = line.match(/^\[?((?:\d+:)?\d+:\d\d)(?:[.,](\d+))?\]?\s*(.*)/);
    if (m) {
      if (
        !/^(?:\d+:)?[0-5]?\d:[0-5]\d$/.test(m[1]) &&
        !/^\d{2,}:[0-5]\d$/.test(m[1])
      )
        throw Error("Invalid timestamp: " + m[1]);
      at =
        m[1].split(":").reduce((n, x) => 60 * n + Number(x), 0) +
        Number("0." + (m[2] || 0));
      line = m[3];
      vtt = line.startsWith("-->");
      if (vtt) continue;
    }
    const clean = line.replace(/<[^>]+>/g, "").trim();
    if (at !== null && clean && (!vtt || clean !== last)) {
      cues.push({ at, text: clean });
      last = clean;
    }
  }
  if (raw.trim() && !cues.length)
    throw Error(
      "Add timestamps to your transcript, for example 00:12 followed by the spoken text.",
    );
  return cues.sort((a, b) => a.at - b.at);
}
const stop = new Set(
  "this that which there these those into from your their then they through over more than about will also have been were with under some such when where what other them many does while between each such without because before after only often based most first using used during".split(
    " ",
  ),
);
function terms(s: string) {
  return (
    s.toLowerCase().match(/[\p{L}\p{M}][\p{L}\p{M}\d-]{3,}/gu) || []
  ).filter((t) => !stop.has(t));
}
// Weighted TextRank on sentence overlap. Sparse edges keep long caption files responsive.
function rank(lines: Cue[]) {
  const tokens = lines.map((x) => new Set(terms(x.text))),
    inverted = new Map<string, number[]>();
  tokens.forEach((set, i) =>
    set.forEach((w) => {
      if (!inverted.has(w)) inverted.set(w, []);
      inverted.get(w)!.push(i);
    }),
  );
  const graph = tokens.map(() => new Map<number, number>());
  for (const hits of inverted.values()) {
    if (hits.length > Math.max(12, lines.length * 0.6)) continue;
    hits.forEach((i, k) =>
      hits.slice(k + 1, k + 16).forEach((j) => {
        const weight =
          (graph[i].get(j) || 0) +
          1 / Math.sqrt(tokens[i].size * tokens[j].size);
        graph[i].set(j, weight);
        graph[j].set(i, weight);
      }),
    );
  }
  const sum = graph.map((g) => [...g.values()].reduce((a, b) => a + b, 0) || 1);
  let scores = lines.map(() => 1);
  for (let k = 0; k < 14; k++)
    scores = graph.map((g) => {
      let s = 0.15;
      g.forEach((v, j) => (s += (0.85 * v * scores[j]) / sum[j]));
      return s;
    });
  // The leading latent semantic component of the sparse sentence/term matrix.
  // Refit on this part alone. No vocabulary or distractors cross lesson boundaries.
  const weights = tokens.map((set) =>
    Array.from(
      set,
      (w) =>
        [
          w,
          1 + Math.log((lines.length + 1) / (1 + inverted.get(w)!.length)),
        ] as const,
    ),
  );
  let latent = lines.map(() => 1);
  for (let step = 0; step < 8; step++) {
    const column = new Map<string, number>();
    weights.forEach((row, i) =>
      row.forEach(([w, k]) =>
        column.set(w, (column.get(w) || 0) + k * latent[i]),
      ),
    );
    const next = weights.map(
      (row) =>
        row.reduce((n, [w, k]) => n + k * column.get(w)!, 0) /
        Math.max(1, row.length),
    );
    const norm = next.reduce((a, x) => Math.max(a, x), 1);
    latent = next.map((n) => n / norm);
  }
  scores = scores.map((s, i) => s + latent[i]);
  return {
    words: [...inverted.keys()].sort(
      (a, b) => inverted.get(b)!.length - inverted.get(a)!.length,
    ),
    best: lines.map((_, i) => i).sort((a, b) => scores[b] - scores[a]),
  };
}
function sentences(cues: Cue[]) {
  const result: Cue[] = [];
  let text = "",
    at = 0;
  for (const cue of cues) {
    for (const piece of cue.text
      .replace(/([.!?।。])\s+/gu, "$1\n")
      .split("\n")) {
      if (!text) at = cue.at;
      text = (text + " " + piece).trim();
      if (/[.!?।。]$/.test(text) || text.length >= 180) {
        result.push({ text, at });
        text = "";
      }
    }
  }
  if (text) result.push({ text, at });
  return result.filter((c) => c.text.length >= 8 && c.text.length < 900);
}
function mix<T>(a: T[]) {
  return a
    .map((v) => ({ v, n: Math.random() }))
    .sort((a, b) => a.n - b.n)
    .map((x) => x.v);
}
export function extract(cues: Cue[]) {
  const lines = sentences(cues),
    { words, best } = rank(lines);
  const chosen: number[] = [],
    seen = new Set<string>();
  for (const i of best) {
    const text = lines[i].text.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(text)) continue;
    if (
      chosen.length >= 2 &&
      chosen.some((j) => Math.abs(lines[j].at - lines[i].at) < 12)
    )
      continue;
    chosen.push(i);
    seen.add(text);
    if (chosen.length === 6) break;
  }
  const notes = chosen
    .sort((a, b) => a - b)
    .map((i) => ({ text: lines[i].text, at: Math.floor(lines[i].at) }));
  const quiz: Quiz[] = [],
    used = new Set<string>();
  for (const note of notes) {
    const source = note.text,
      available = terms(source);
    const answer = words.find(
      (w) => available.includes(w) && !used.has(w) && w.length < 70,
    );
    if (!answer) continue;
    const pool = words.filter((w) => !available.includes(w) && w.length < 70);
    const options = [answer, ...pool.slice(0, 3)];
    if (options.length < 2)
      options.push(
        ...Array.from(new Set(available.filter((w) => w !== answer))).slice(
          0,
          2,
        ),
      );
    if (options.length < 2) continue;
    const prompt = source.replace(
      new RegExp(
        "(^|[^\\p{L}\\p{M}\\d-])" + answer + "(?![\\p{L}\\p{M}\\d-])",
        "giu",
      ),
      "$1_____",
    );
    if (prompt === source) continue;
    used.add(answer);
    quiz.push({
      prompt,
      answer,
      options: mix(options),
      why: source,
      at: note.at,
    });
    if (quiz.length === 3) break;
  }
  return { notes, quiz, title: words.slice(0, 3).join(" · ") };
}
export function studyPart(l: Lesson, cues: Cue[]) {
  const chunk = cues.filter(
    (c) => c.at >= l.start && c.at < (l.end ?? Infinity),
  );
  const { notes, quiz, title } = extract(chunk);
  return {
    ...l,
    notes,
    quiz,
    basis: notes.length ? "Video transcript · key points" : "",
    concepts: title,
  };
}
export function parts(
  video: string,
  start: number,
  meta: Meta,
  minutes: number,
): Lesson[] {
  const result: Lesson[] = [];
  const limit = meta.duration;
  if (
    start < 0 ||
    start >= limit ||
    minutes <= 0 ||
    !Number.isSafeInteger(limit) ||
    limit > 31536000
  )
    throw Error("Check the video duration and start time.");
  for (let t = start; t < limit; t += minutes * 60) {
    const end = Math.min(t + minutes * 60, limit);
    const chapter = meta.chapters
      .filter((c) => c.at <= t + (end - t) / 2)
      .at(-1);
    const { concepts, ...lesson } = studyPart(
      { video, start: t, end, title: "", body: "" },
      meta.cues,
    );
    const title =
      (limit - start > minutes * 60
        ? "Part " + (result.length + 1) + " · "
        : "") + (chapter?.name || concepts || meta.title);
    result.push({ ...lesson, title: title.slice(0, 200) });
  }
  return result;
}
import library from "./librarySources.json";
export function libraryParts(
  video: string,
  start: number,
  title: string,
  size: number,
  cues: Cue[] = [],
) {
  if (video !== library.video) return null;
  return parts(
    video,
    start,
    { title, duration: library.duration, chapters: library.chapters, cues },
    size,
  );
}
export function cleanLegacy(l: Lesson & { reference?: string }): Lesson {
  if (
    l.reference ||
    /background|viewing guide|limited source|on-device ai/i.test(l.basis || "")
  ) {
    return {
      title: l.title,
      body: "",
      video: l.video,
      start: l.start,
      end: l.end,
    };
  }
  return l;
}
export function validQuiz(q: Quiz) {
  return (
    !!q &&
    [q.prompt, q.why, q.answer].every(
      (v) => typeof v === "string" && v.length > 0 && v.length < 1500,
    ) &&
    Array.isArray(q.options) &&
    q.options.length >= 2 &&
    q.options.length <= 8 &&
    q.options.every(
      (v) => typeof v === "string" && v.length > 0 && v.length < 500,
    ) &&
    new Set(q.options).size === q.options.length &&
    q.options.includes(q.answer)
  );
}

// Use the official embed when the metadata service cannot see a public duration.
export async function playerInfo(id: string) {
  const target = document.getElementById("duration-preview");
  if (!target) return;
  const w = window as any;
  if (!w.YT?.Player) {
    if (!document.getElementById("yt-library")) {
      const script = document.createElement("script");
      script.id = "yt-library";
      script.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(script);
    }
    for (let n = 0; n < 50 && !w.YT?.Player; n++)
      await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!w.YT?.Player) return;
  const node = document.createElement("div");
  target.replaceChildren(node);
  let player: any;
  try {
    return await new Promise<{ duration: number; title: string } | undefined>(
      (resolve) => {
        const timer = setTimeout(() => resolve(undefined), 8000);
        player = new w.YT.Player(node, {
          videoId: id,
          host: "https://www.youtube-nocookie.com",
          playerVars: { origin: location.origin },
          events: {
            onReady: () => {
              clearTimeout(timer);
              resolve({
                duration: Math.ceil(player.getDuration()),
                title: player.getVideoData()?.title || "",
              });
            },
            onError: () => {
              clearTimeout(timer);
              resolve(undefined);
            },
          },
        });
      },
    );
  } finally {
    player?.destroy();
    target.replaceChildren();
  }
}
