"use client";
import { useState, useEffect, useRef } from "react";
import {
  Plus,
  BookOpen,
  Search,
  Play,
  Check,
  Copy,
  Trash2,
  Layers,
  Globe,
} from "lucide-react";
import {
  playerInfo,
  clock,
  seconds,
  transcript,
  parts,
  libraryParts,
  cleanLegacy,
  studyPart,
  type Cue,
  type Meta,
  type Lesson,
} from "./study";
import QuizPanel from "./Quiz";
import {
  Sun,
  Moon,
  RectangleHorizontal,
  Minimize2,
  Sparkles,
} from "lucide-react";
import { completion } from "./progress";
import { useMemo } from "react";
type Course = { title: string; author: string; lessons: Lesson[]; id: string };
const empty: Course = { title: "", author: "", lessons: [], id: "" };
function starter(id: string, title: string, content: string[][]): Course {
  return {
    id,
    title,
    author: "Folio",
    lessons: content.map(([title, body]) => ({
      title,
      body,
      start: 0,
      video: "",
    })),
  };
}
const starters = [
  starter("python", "Python for beginners", [
    [
      "Name a value",
      "A variable lets you use a name for a value. Try this in a Python shell.\n\nprice = 12\nquantity = 3\nprint(price * quantity)\n\nThe product is 36. Change quantity to 5. Predict the result before you run the code.",
    ],
    [
      "Work with a list",
      "Put several values between square brackets. The first item has index zero.\n\nprices = [12, 8, 5]\nprint(prices[0])\nprint(sum(prices))\n\nYou should see 12 and then 25. Add a fourth price and calculate the new average using sum(prices) / len(prices).",
    ],
    [
      "Build a budget check",
      'Use a condition to choose which message to display. Indent each branch by four spaces.\n\nbudget = 20\nprices = [12, 8, 5]\nif sum(prices) > budget:\n    print("Over budget")\nelse:\n    print("Within budget")\n\nTry a budget of 25. The result changes because the total equals the budget. Modify the program to print how much remains.',
    ],
  ]),
  starter("design", "Design a clearer interface", [
    [
      "Choose one goal",
      "Imagine a student reopening a half-finished lesson. Their first goal is to resume it. Write the single action that best matches that goal. A specific label like “Resume lesson 3” tells the student exactly what will happen.",
    ],
    [
      "Build hierarchy",
      "Sketch a narrow phone screen. Place a course title, lesson name and resume button above the fold. Make the primary action prominent with contrast and spacing. Put editing and sharing below the lesson information.",
    ],
    [
      "Test the sketch",
      "Show the sketch for five seconds. Hide it and ask which lesson was next and where to tap. If either answer is unclear, simplify one element, then test again. Keep the version that people understood most quickly.",
    ],
  ]),
  starter("learning", "Study with active recall", [
    [
      "Retrieve before rereading",
      "Read a short section once and close it. Write three points from memory. Retrieval forces you to reconstruct the material and reveals gaps that can be hard to notice while rereading.",
    ],
    [
      "Make useful cards",
      "Turn each missed point into a short question. Ask for one idea per card. Replace “Describe Python” with “What index selects the first element of a Python list?” Put zero on the back and add a small example.",
    ],
    [
      "Plan the next review",
      "Try the questions again tomorrow without looking at your notes. Check the answers immediately. Review missed cards again soon and leave a longer interval for cards you recalled comfortably. Record what changed after a week.",
    ],
  ]),
];
function parse(raw: string) {
  const url = new URL(raw),
    p = url.pathname.split("/"),
    q = url.searchParams;
  if (
    !["https:", "http:"].includes(url.protocol) ||
    ![
      "www.youtube.com",
      "youtube.com",
      "m.youtube.com",
      "youtu.be",
      "music.youtube.com",
    ].includes(url.hostname)
  )
    throw Error();
  const v =
    url.hostname === "youtu.be"
      ? p[1]
      : q.get("v") || (["shorts", "embed", "live"].includes(p[1]) ? p[2] : "");
  const list = q.get("list") || "";
  const video = /^[\w-]{11}$/.test(v)
    ? v
    : /^[\w-]{10,100}$/.test(list)
      ? "list:" + list
      : "";
  if (!video) throw Error();
  const time = q.get("t") || q.get("start") || "0";
  const start =
    Number(time) ||
    [...time.matchAll(/(\d+)([hms])/g)].reduce(
      (n, m) =>
        n + Number(m[1]) * (m[2] === "h" ? 3600 : m[2] === "m" ? 60 : 1),
      0,
    );
  return { video, start };
}
export default function Page() {
  const [courses, setCourses] = useState<Course[]>([]),
    [draft, setDraft] = useState<Course>(empty),
    [dark, setDark] = useState(false),
    [theater, setTheater] = useState(false),
    [cueMap, setCueMap] = useState<Record<string, Cue[]>>({}),
    [input, setInput] = useState(""),
    [captionState, setCaptionState] = useState(""),
    [entry, setEntry] = useState(0),
    [size, setSize] = useState(10),
    [source, setSource] = useState(""),
    [duration, setDuration] = useState(""),
    [topicName, setTopicName] = useState(""),
    [info, setInfo] = useState(""),
    [replay, setReplay] = useState<{
      key: string;
      at: number;
      nonce: number;
    } | null>(null),
    [edit, setEdit] = useState(false),
    [links, setLinks] = useState(""),
    [query, setQuery] = useState(""),
    [selected, select] = useState(""),
    [index, setIndex] = useState(0),
    [busy, setBusy] = useState(false),
    [message, msg] = useState(""),
    [mine, setMine] = useState<string[]>([]),
    [done, setDone] = useState<string[]>([]),
    [filter, setFilter] = useState("Explore"),
    [loading, setLoading] = useState(true);
  async function refresh() {
    try {
      const res = await fetch("/api/courses", { cache: "no-store" });
      if (!res.ok) throw Error();
      const data = (await res.json()) as Course[];
      setCourses(
        data.map((x) => ({ ...x, lessons: x.lessons.map(cleanLegacy) })),
      );
    } catch {
      msg("Shared courses are temporarily unavailable. Try refreshing.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    const pref = localStorage.getItem("folioTheme");
    setDark(
      pref
        ? pref === "dark"
        : matchMedia("(prefers-color-scheme: dark)").matches,
    );
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTheater(false);
    };
    window.addEventListener("keydown", escape);
    const route = () => {
      setTheater(false);
      setReplay(null);
      setInput("");
      const id = location.hash.slice(1);
      select(id);
      let saved;
      try {
        saved = JSON.parse(localStorage.getItem("resume:" + id) || "null");
      } catch {}
      const valid =
        saved &&
        [10, 15, 20].includes(saved.size) &&
        Number.isSafeInteger(saved.time) &&
        saved.time >= saved.origin &&
        saved.time < saved.end;
      setSize(valid ? saved.size : 10);
      setEntry(valid ? saved.time : 0);
      setIndex(
        valid ? Math.floor((saved.time - saved.origin) / (saved.size * 60)) : 0,
      );
      setEdit(false);
      window.scrollTo(0, 0);
    };
    route();
    window.addEventListener("hashchange", route);
    const stored = JSON.parse(localStorage.getItem("draft") || "null") || empty;
    setDraft({ ...stored, lessons: stored.lessons.map(cleanLegacy) });
    setMine(JSON.parse(localStorage.getItem("mine") || "[]"));
    setDone(JSON.parse(localStorage.getItem("done") || "[]"));
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("keydown", escape);
      window.removeEventListener("hashchange", route);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  function update(v: Partial<Course>) {
    let d = { ...draft, ...v };
    localStorage.setItem("draft", JSON.stringify(d));
    setDraft(d);
  }
  function home() {
    location.hash = "";
    select("");
    setEdit(false);
    msg("");
    setFilter("Explore");
    setQuery("");
    refresh();
  }
  function open(id: string) {
    location.hash = id;
    select(id);
    setIndex(0);
    msg("");
    setEdit(false);
    scrollTo(0, 0);
  }
  async function generate() {
    setBusy(true);
    msg("");
    setInfo("Reading YouTube metadata…");
    try {
      const urls = links.trim().split(/\s+/).map(parse);
      if (
        urls.length > 1 &&
        (source.trim() || duration.trim() || topicName.trim())
      )
        throw Error(
          "Add one video at a time when supplying a transcript, title or duration.",
        );
      const lessons: Lesson[] = [];
      let title = "";
      for (const { video, start } of urls) {
        if (video.startsWith("list:"))
          throw Error(
            "For automatic generation, paste individual video links. Select Add video only to keep a playlist together.",
          );
        if (!Number.isSafeInteger(start) || start < 0)
          throw Error("Invalid start time.");
        const res = await fetch("/api/source?id=" + video);
        if (!res.ok) throw Error("Could not load YouTube. Please try again.");
        const meta = (await res.json()) as Meta;
        const known = libraryParts(video, start, meta.title, size);
        if (known) {
          meta.title ||= "Complete Linux Course for DevOps";
          meta.duration = known.at(-1)?.end || meta.duration;
        }
        if (
          (!meta.duration && !duration.trim()) ||
          (!meta.title && !topicName.trim())
        ) {
          setInfo("Checking the duration with the YouTube player…");
          const extra = await playerInfo(video);
          if (extra) {
            meta.duration ||= extra.duration;
            meta.title ||= extra.title;
          }
        }
        if (topicName.trim()) meta.title = topicName.trim();
        if (!meta.title)
          throw Error(
            "YouTube did not return a title. Enter the topic under Source options.",
          );
        title = title || meta.title;
        const supplied = source.trim() ? transcript(source) : [];
        if (supplied.length) meta.cues = supplied;
        if (duration.trim()) {
          meta.duration = seconds(duration);
          if (!meta.duration)
            throw Error("Use hours:minutes:seconds for the duration.");
        }
        const existing = !duration.trim()
          ? libraryParts(video, start, meta.title, size, meta.cues)
          : null;
        if (!existing && !meta.duration)
          throw Error(
            "YouTube did not return a duration. Enter it under Source options to split the video.",
          );

        if (
          supplied.length &&
          supplied.every((x) => x.at === 0) &&
          meta.duration > size * 60
        )
          throw Error(
            "Use timestamped captions to match notes to a long video.",
          );
        setInfo("Building " + size + "-minute lessons and review questions…");
        const chunk = existing || parts(video, start, meta, size);
        if (!chunk.length) throw Error("Check the start time.");
        lessons.push(...chunk);
      }
      update({
        lessons: [...draft.lessons, ...lessons],
        title: draft.title || title.slice(0, 120),
      });
      setLinks("");
      setSource("");
      setDuration("");
      setTopicName("");
      msg(
        lessons.length +
          " lessons created. " +
          lessons.filter((x) => x.notes?.length).length +
          " have transcript notes. " +
          (lessons.some((x) => !x.notes?.length)
            ? "Parts without captions stay video-only. You can attach a timestamped transcript in the course."
            : "Review before publishing."),
      );
    } catch (e) {
      msg(
        e instanceof Error && e.message
          ? e.message
          : "Check the video link or add a transcript.",
      );
    } finally {
      setBusy(false);
      setInfo("");
    }
  }
  async function add() {
    setBusy(true);
    msg("");
    try {
      const parsed = links.trim().split(/\s+/).map(parse);
      const lessons = await Promise.all(
        parsed.map(async ({ video, start }, i) => {
          let title = video.startsWith("list:")
            ? "YouTube playlist"
            : "Lesson " + (draft.lessons.length + i + 1);
          if (!video.startsWith("list:"))
            try {
              const data = (await (
                await fetch("/api/courses?video=" + video)
              ).json()) as { title?: string };
              title = data.title || title;
            } catch {}
          return { title, start, video, body: "" };
        }),
      );
      update({
        lessons: [...draft.lessons, ...lessons],
        title: draft.title || lessons[0].title.slice(0, 120),
      });
      setLinks("");
    } catch {
      msg("Use a full YouTube video or playlist URL on each line.");
    } finally {
      setBusy(false);
    }
  }
  async function publish(remove = "") {
    if (
      !confirm(
        remove
          ? "Remove this course from the shared library?"
          : "Publish the title, display name, lesson text and YouTube links for everyone to see?",
      )
    )
      return;
    setBusy(true);
    msg("");
    try {
      const key = localStorage.getItem("editKey") || crypto.randomUUID();
      localStorage.setItem("editKey", key);
      const res = await fetch("/api/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Folio": "publish" },
        body: JSON.stringify(
          remove
            ? { remove, key }
            : { ...draft, key, author: draft.author.trim() || "Guest" },
        ),
      });
      const data = (await res.json()) as { id: string; error?: string };
      if (!res.ok) throw Error(data.error);
      const next = remove
        ? mine.filter((x) => x !== remove)
        : [data.id, ...mine];
      setMine(next);
      localStorage.setItem("mine", JSON.stringify(next));
      await refresh();
      if (remove) home();
      else {
        update(empty);
        open(data.id);
        msg("Published to the shared library.");
      }
    } catch (e) {
      msg((e as Error).message || "Could not connect. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const all = useMemo(
      () => [
        ...courses.map((x) => {
          const original = x.lessons[0];
          if (x.lessons.length !== 1 || original.end || original.quiz?.length)
            return x;
          const split = libraryParts(
            original.video,
            original.start,
            x.title,
            size,
          );
          if (!split) return x;
          if (original.body)
            split[0].body = original.body + "\n\n" + split[0].body;
          return { ...x, lessons: split };
        }),
        ...starters,
      ],
      [courses, size],
    ),
    c = all.find((x) => x.id === selected),
    rawLesson = c?.lessons[index],
    activeVideo = rawLesson?.video || "",
    sourceKey = selected + ":" + activeVideo,
    activeCues = cueMap[sourceKey],
    l = useMemo(
      () =>
        rawLesson &&
        activeCues?.some(
          (t) => t.at >= rawLesson.start && t.at < (rawLesson.end ?? Infinity),
        )
          ? studyPart(rawLesson, activeCues)
          : rawLesson,
      [rawLesson, activeCues],
    ),
    key =
      selected + "-" + (l?.end ? l.video + "-" + l.start + "-" + l.end : index);
  const canStudy = !!activeVideo && !activeVideo.startsWith("list:");
  useEffect(() => {
    if (!canStudy || edit) return;
    let live = true;
    setInput("");
    setCaptionState("");
    const cached = localStorage.getItem("cues:" + sourceKey);
    if (cached && !activeCues) {
      setCueMap((m) => ({ ...m, [sourceKey]: JSON.parse(cached) }));
      return;
    }
    if (activeCues || rawLesson?.notes?.length) return;
    setCaptionState("Looking for timed captions…");
    fetch("/api/source?id=" + activeVideo)
      .then(async (r) => {
        const data = (await r.json()) as Meta;
        if (!live) return;
        if (data.cues?.length)
          setCueMap((m) => ({ ...m, [sourceKey]: data.cues }));
        setCaptionState("");
      })
      .catch(() => {
        if (live) setCaptionState("Could not reach captions.");
      });
    return () => {
      live = false;
    };
  }, [sourceKey, edit, canStudy, activeCues]);
  function attach() {
    try {
      const cues = transcript(input);
      if (!cues.length || !c) throw Error("Paste timestamped text first.");
      const match = c.lessons.filter(
        (x) =>
          x.video === activeVideo &&
          cues.some((y) => y.at >= x.start && y.at < (x.end ?? Infinity)),
      );
      if (!match.length) throw Error("No timestamps overlap these lessons.");
      if (
        c.lessons.filter((x) => x.video === activeVideo).length > 1 &&
        cues.every((x) => !x.at)
      )
        throw Error("Use timestamped captions for a multi-part video.");
      setCueMap((m) => ({ ...m, [sourceKey]: cues }));
      setInput("");
      try {
        localStorage.setItem("cues:" + sourceKey, JSON.stringify(cues));
        msg(
          "Transcript saved on this device. " +
            match.length +
            " parts matched.",
        );
      } catch {
        msg("Transcript applied for this visit. Browser storage is full.");
      }
    } catch (e) {
      setCaptionState((e as Error).message);
    }
  }
  async function publishNotes() {
    if (
      !c ||
      !activeCues ||
      !confirm(
        "Make the selected transcript excerpts and quizzes public for this course? The full transcript stays on this device.",
      )
    )
      return;
    setBusy(true);
    try {
      const updated = c.lessons.map((part) =>
        part.video === activeVideo &&
        activeCues.some(
          (t) => t.at >= part.start && t.at < (part.end ?? Infinity),
        )
          ? studyPart(part, activeCues)
          : part,
      );
      const r = await fetch("/api/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Folio": "publish" },
        body: JSON.stringify({
          replace: c.id,
          key: localStorage.getItem("editKey"),
          title: c.title,
          author: c.author,
          lessons: updated,
        }),
      });
      if (!r.ok)
        throw Error(
          "Unable to update. Use the browser that published this course.",
        );
      await refresh();
      msg("Published lesson notes and quizzes.");
    } catch (e) {
      msg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  // Keep the iframe node stable across all lesson and duration changes.
  const frame = useRef<HTMLIFrameElement>(null);
  const playhead = useRef<{ url: string; at: number } | null>(null);
  const playerOrigin = "https://www.youtube-nocookie.com";
  const flexible =
    !!c &&
    c.lessons.length > 1 &&
    courses.find((x) => x.id === c.id)?.lessons.length === 1;
  const origin = c?.lessons[0]?.start ?? 0;
  const finish = c?.lessons.at(-1)?.end ?? 0;
  const credit = useMemo(
    () => completion(done, selected + "-" + activeVideo + "-"),
    [done, selected, activeVideo],
  );
  const isDone = (x: Lesson, i: number) =>
    x.end
      ? flexible
        ? credit.seconds(x.start, x.end) === x.end - x.start
        : done.includes(selected + "-" + x.video + "-" + x.start + "-" + x.end)
      : done.includes(selected + "-" + i);
  const reviewing = replay && (replay.key === key || flexible);
  const from = reviewing
    ? replay.at
    : flexible
      ? Math.max(origin, entry)
      : (l?.start ?? 0);
  function saveAt(time: number, minutes: number) {
    if (!flexible || time < origin || time >= finish) return;
    try {
      localStorage.setItem(
        "resume:" + selected,
        JSON.stringify({
          time: Math.floor(time),
          size: minutes,
          origin,
          end: finish,
        }),
      );
    } catch {}
  }
  const playerURL = !l?.video
    ? ""
    : playerOrigin +
      "/embed/" +
      (l.video.startsWith("list:")
        ? "videoseries?list=" + l.video.slice(5)
        : l.video +
          "?start=" +
          from +
          (l.end && !flexible ? "&end=" + l.end : "") +
          "&enablejsapi=1&playsinline=1" +
          (reviewing ? "&replay=" + replay.nonce : ""));
  // Size changes only move the stop boundary. Replacing the iframe URL here
  // would restart buffering, drop playback, and discard the current timestamp.
  useEffect(() => {
    if (!playerURL || !l || !flexible || !l.end || edit) return;
    const end = l.end;
    let previous = -1,
      state = -1,
      stopped = false;
    function receive(event: MessageEvent) {
      if (
        event.source !== frame.current?.contentWindow ||
        event.origin !== playerOrigin
      )
        return;
      let data;
      try {
        data =
          typeof event.data === "string" ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (data?.event !== "infoDelivery" && data?.event !== "initialDelivery")
        return;
      const time = data.info?.currentTime;
      state = data.info?.playerState ?? state;
      if (!Number.isFinite(time) || time < 0) return;
      if (time === 0 && from > 0 && state !== 1 && state !== 2) return;
      if (time >= end) {
        if (!stopped && (state === 1 || state === -1)) {
          stopped = true;
          frame.current?.contentWindow?.postMessage(
            JSON.stringify({ event: "command", func: "pauseVideo", args: [] }),
            playerOrigin,
          );
        }
        return;
      }
      stopped = false;
      const second = Math.floor(time);
      playhead.current = { url: playerURL, at: second };
      if (previous !== second) {
        previous = second;
        saveAt(second, size);
      }
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [playerURL, selected, flexible, size, origin, finish, l?.end, edit]);
  function changeSize(minutes: number) {
    if (minutes === size) return;
    if (!edit && flexible && l?.end) {
      const time =
        playhead.current?.url === playerURL ? playhead.current.at : from;
      setIndex(Math.floor((Math.max(time, origin) - origin) / (minutes * 60)));
      saveAt(time, minutes);
      requestAnimationFrame(() => {
        const list = document.querySelector("aside"),
          active = list?.querySelector<HTMLElement>("button.on");
        if (list && active) list.scrollTop = active.offsetTop;
      });
    }
    setSize(minutes);
  }
  const sizes = (
    <div className="row sizes">
      <b>Part length</b>
      {[10, 15, 20].map((n) => (
        <button
          type="button"
          disabled={busy}
          key={n}
          aria-pressed={size === n}
          className={size === n ? "on" : ""}
          onClick={() => changeSize(n)}
        >
          {n} min
        </button>
      ))}
    </div>
  );
  const selectPart = (i: number) => {
    requestAnimationFrame(() => {
      const a = document.querySelector("aside"),
        b = document.querySelector<HTMLElement>("aside button.on");
      if (a && b) a.scrollTop = b.offsetTop;
    });
    const at = c?.lessons[i]?.start ?? 0;
    playhead.current = null;
    setEntry(at);
    saveAt(at, size);
    setIndex(i);
    setReplay(null);
    document.querySelector(".reader")?.scrollIntoView({ block: "start" });
  };
  const list = all.filter(
    (x) =>
      (filter === "Explore" ||
        (filter === "My courses"
          ? mine.includes(x.id)
          : !!x.lessons[0].video)) &&
      (x.title + " " + x.author).toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <header>
        <div>
          <button className="brand" onClick={home}>
            <img width="32" src="/favicon.svg" alt="" />
            Folio
          </button>
          <button
            className="themeToggle"
            title={dark ? "Light mode" : "Dark mode"}
            aria-label={dark ? "Light mode" : "Dark mode"}
            onClick={() => {
              setDark(!dark);
              localStorage.setItem("folioTheme", dark ? "light" : "dark");
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          <button className="plain" onClick={home}>
            Library
          </button>
          <button
            className="orange"
            onClick={() => {
              setEdit(true);
              msg("");
              scrollTo(0, 0);
            }}
          >
            <Plus />
            {draft.lessons.length ? "Resume draft" : "New course"}
          </button>
        </div>
      </header>
      <main>
        {message && <p role="status">{message}</p>}
        {edit ? (
          <section className="paper">
            <small>COURSE BUILDER</small>
            <h1>Create a course</h1>
            <p>
              Paste a YouTube link to create short lessons, notes and quizzes.
              Drafts stay in this browser until you publish.
            </p>
            <label>
              YouTube links
              <textarea
                value={links}
                placeholder="Paste one video or playlist URL per line"
                onChange={(e) => setLinks(e.target.value)}
              />
            </label>
            {sizes}
            <details className="options">
              <summary>Source options · transcript or duration</summary>
              <label>
                Video topic if missing
                <input
                  maxLength={120}
                  value={topicName}
                  onChange={(e) => setTopicName(e.target.value)}
                />
              </label>
              <label>
                Full video duration
                <input
                  placeholder="04:00:00"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                />
              </label>
              <label>
                Authorized transcript · SRT, VTT or timestamped text
                <input
                  type="file"
                  accept=".srt,.vtt,.txt"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setSource(await f.text());
                  }}
                />
                <textarea
                  placeholder="[00:00] First topic…"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                />
              </label>
            </details>
            <p className="source">
              Notes and quizzes use only timed speech from each part. If YouTube
              does not supply captions, add an authorized SRT, VTT or
              timestamped transcript under Source options. Your transcript stays
              on this device. Publishing includes the selected excerpts.
            </p>
            <div className="row">
              <button
                className="orange"
                disabled={busy || !links.trim()}
                onClick={generate}
              >
                <Sparkles />
                Generate course
              </button>
              <button disabled={busy || !links.trim()} onClick={add}>
                <Plus />
                Add video only
              </button>
            </div>
            {info && <p role="status">{info}</p>}
            <div id="duration-preview" />
            <hr />
            <label>
              Course title
              <input
                maxLength={120}
                value={draft.title}
                onChange={(e) => update({ title: e.target.value })}
              />
            </label>
            <label>
              Public display name
              <input
                maxLength={60}
                placeholder="Guest"
                value={draft.author}
                onChange={(e) => update({ author: e.target.value })}
              />
            </label>
            {draft.lessons.map((x, i) => (
              <div className="lesson" key={i}>
                {x.end && (
                  <b>
                    {clock(x.start)} – {clock(x.end)}
                  </b>
                )}
                <label>
                  Lesson {i + 1}
                  <input
                    maxLength={200}
                    value={x.title}
                    onChange={(e) =>
                      update({
                        lessons: draft.lessons.map((y, j) =>
                          i === j ? { ...y, title: e.target.value } : y,
                        ),
                      })
                    }
                  />
                </label>
                <a
                  href={
                    "https://www.youtube.com/" +
                    (x.video.startsWith("list:")
                      ? "playlist?list=" + x.video.slice(5)
                      : "watch?v=" + x.video + "&t=" + x.start)
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  Check on YouTube
                </a>
                <label>
                  Study notes or exercise
                  <textarea
                    maxLength={10000}
                    value={x.body}
                    onChange={(e) =>
                      update({
                        lessons: draft.lessons.map((y, j) =>
                          i === j ? { ...y, body: e.target.value } : y,
                        ),
                      })
                    }
                  />
                </label>
                {x.notes?.length ? (
                  <details className="options">
                    <summary>
                      Preview notes and quiz · {x.quiz?.length || 0} questions
                    </summary>
                    <QuizPanel key={x.title + i} lesson={x} />
                  </details>
                ) : null}

                <div className="row">
                  {i > 0 && (
                    <button
                      onClick={() => {
                        const a = [...draft.lessons];
                        a.splice(i - 1, 0, ...a.splice(i, 1));
                        update({ lessons: a });
                      }}
                    >
                      Move up
                    </button>
                  )}
                  <button
                    onClick={() =>
                      update({
                        lessons: draft.lessons.filter((_, j) => i !== j),
                      })
                    }
                  >
                    <Trash2 />
                    Remove
                  </button>
                </div>
              </div>
            ))}
            <p>
              Only share material you have permission to publish. Keep this
              browser’s data to manage your courses.
            </p>
            <div className="row">
              <button
                className="orange"
                disabled={
                  busy ||
                  !!links.trim() ||
                  !draft.title.trim() ||
                  !draft.lessons.length
                }
                onClick={() => publish()}
              >
                <Globe />
                Publish course
              </button>
              <button onClick={home}>Save draft and close</button>
            </div>
          </section>
        ) : c && l ? (
          <section>
            <div className="row">
              <button onClick={home}>All courses</button>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(location.href);
                    msg("Course link copied.");
                  } catch {
                    msg(location.href);
                  }
                }}
              >
                <Copy />
                Copy course link
              </button>
              {mine.includes(c.id) && (
                <button disabled={busy} onClick={() => publish(c.id)}>
                  Unpublish
                </button>
              )}
            </div>
            <h1>{c.title}</h1>
            <p>
              By {c.author} · {c.lessons.length} lessons
            </p>
            {flexible && (
              <>
                <p className="completion">
                  {clock(credit.seconds(origin, finish))} of{" "}
                  {clock(finish - origin)} marked complete
                </p>
                {sizes}
              </>
            )}
            {c.lessons.length > 1 && (
              <label className="picker">
                Jump to lesson
                <select
                  value={index}
                  onChange={(e) => selectPart(Number(e.target.value))}
                >
                  {c.lessons.map((x, i) => (
                    <option key={i} value={i}>
                      {x.end ? clock(x.start) + " · " : ""}
                      {x.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className={theater && l.video ? "reader theater" : "reader"}>
              <article className="paper">
                {l.video && (
                  <div className="movieTools">
                    <button
                      aria-pressed={theater}
                      onClick={() => {
                        setTheater(!theater);
                        requestAnimationFrame(() =>
                          document
                            .querySelector(".reader")
                            ?.scrollIntoView({ block: "start" }),
                        );
                      }}
                    >
                      {theater ? <Minimize2 /> : <RectangleHorizontal />}
                      {theater ? "Exit theater" : "Theater mode"}
                    </button>
                  </div>
                )}
                {l.video && (
                  <div className="playerSlot">
                    <iframe
                      ref={frame}
                      title={l.title}
                      allowFullScreen
                      allow="encrypted-media; picture-in-picture"
                      src={playerURL}
                      onLoad={(e) =>
                        e.currentTarget.contentWindow?.postMessage(
                          JSON.stringify({ event: "listening", id: "folio" }),
                          playerOrigin,
                        )
                      }
                    />
                  </div>
                )}
                {l.end && (
                  <p className="time">
                    Part {index + 1} / {c.lessons.length} · {clock(l.start)} –{" "}
                    {clock(l.end)}
                  </p>
                )}
                <h2>{l.title}</h2>
                <div className="body">{l.body}</div>
                {canStudy && (
                  <div className="captionTools">
                    {!l.notes?.length && (
                      <p>
                        {captionState ||
                          "This part has no timed captions. Add the video transcript to generate study notes and a quiz."}
                      </p>
                    )}
                    <details key={sourceKey}>
                      <summary>
                        {activeCues
                          ? "Manage transcript"
                          : "Add timestamped transcript"}
                      </summary>
                      <p>
                        Use one authorized file for the entire video. Each part
                        uses only the lines that start inside its time range.
                      </p>
                      <input
                        type="file"
                        accept=".srt,.vtt,.txt"
                        aria-label="Transcript file"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (f) setInput(await f.text());
                        }}
                      />
                      <textarea
                        aria-label="Timestamped transcript"
                        value={input}
                        placeholder="[00:15] Spoken words…"
                        onChange={(e) => setInput(e.target.value)}
                      />
                      <div className="row">
                        <button
                          className="orange"
                          disabled={!input.trim()}
                          onClick={attach}
                        >
                          Generate study material
                        </button>
                        {activeCues && (
                          <button
                            onClick={() => {
                              localStorage.removeItem("cues:" + sourceKey);
                              setCueMap((m) => {
                                const n = { ...m };
                                delete n[sourceKey];
                                return n;
                              });
                              msg("Local transcript cleared.");
                            }}
                          >
                            Clear local transcript
                          </button>
                        )}
                        {mine.includes(c.id) && activeCues && (
                          <button disabled={busy} onClick={publishNotes}>
                            Publish notes and quizzes
                          </button>
                        )}
                      </div>
                      {captionState && l.notes?.length ? (
                        <p>{captionState}</p>
                      ) : null}
                    </details>
                  </div>
                )}
                <QuizPanel
                  key={key + String(l.notes?.[0]?.text)}
                  lesson={l}
                  replay={(at) => {
                    playhead.current = null;
                    saveAt(at, size);
                    setReplay({ key, at, nonce: Date.now() });
                    document.querySelector(".reader")?.scrollIntoView();
                  }}
                />
                <div className="row">
                  <button
                    className="orange"
                    onClick={() => {
                      const a =
                        flexible && l.end
                          ? credit.toggle(l.start, l.end)
                          : done.includes(key)
                            ? done.filter((x) => x !== key)
                            : [...done, key];
                      setDone(a);
                      localStorage.setItem("done", JSON.stringify(a));
                    }}
                  >
                    <Check />
                    {isDone(l, index) ? "Completed" : "Mark complete"}
                  </button>
                  {index > 0 && (
                    <button onClick={() => selectPart(index - 1)}>
                      Previous lesson
                    </button>
                  )}
                  {index + 1 < c.lessons.length && (
                    <button onClick={() => selectPart(index + 1)}>
                      Next lesson
                    </button>
                  )}
                </div>
              </article>
              <aside>
                {c.lessons.map((x, i) => (
                  <button
                    className={i === index ? "on" : ""}
                    key={i}
                    onClick={() => selectPart(i)}
                  >
                    {isDone(x, i) ? <Check /> : <BookOpen />}
                    <span>
                      {x.title}
                      {x.end && (
                        <em>
                          {clock(x.start)} – {clock(x.end)}
                          {flexible &&
                            !isDone(x, i) &&
                            credit.seconds(x.start, x.end) > 0 &&
                            " · " +
                              clock(credit.seconds(x.start, x.end)) +
                              " complete"}
                        </em>
                      )}
                    </span>
                  </button>
                ))}
              </aside>
            </div>
          </section>
        ) : selected ? (
          <p>
            {loading
              ? "Loading course…"
              : "Course unavailable. Return to the library to explore other courses."}
          </p>
        ) : (
          <>
            <section className="hero">
              <small>OPEN LEARNING LIBRARY</small>
              <h1>Learn together.</h1>
              <p>
                Turn YouTube videos into short lessons, notes and quizzes. Share
                your course with anyone.
              </p>
              <button
                onClick={() => {
                  setEdit(true);
                  msg("");
                }}
              >
                <Plus />
                Create a course
              </button>
            </section>
            <div className="row tools">
              {["Explore", "Community", "My courses"].map((x) => (
                <button
                  key={x}
                  className={filter === x ? "on" : "plain"}
                  onClick={() => setFilter(x)}
                >
                  {x}
                </button>
              ))}
              <label className="search">
                <Search />
                <input
                  type="search"
                  aria-label="Search courses"
                  placeholder="Search courses"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
            </div>
            <div className="grid">
              {list.map((x) => (
                <button className="tile" key={x.id} onClick={() => open(x.id)}>
                  <div className={"art " + x.id}>
                    {x.lessons[0].video &&
                    !x.lessons[0].video.startsWith("list:") ? (
                      <img
                        alt=""
                        src={
                          "https://i.ytimg.com/vi/" +
                          x.lessons[0].video +
                          "/hqdefault.jpg"
                        }
                      />
                    ) : (
                      <strong>
                        {x.id === "python" ? (
                          "Py"
                        ) : x.id === "design" ? (
                          "Aa"
                        ) : x.id === "learning" ? (
                          <Layers />
                        ) : (
                          <Play />
                        )}
                      </strong>
                    )}
                  </div>
                  <div className="info">
                    <small>
                      {x.lessons[0].video ? "COMMUNITY" : "STARTER COURSE"}
                    </small>
                    <h2>{x.title}</h2>
                    <span>
                      {x.author} · {x.lessons.length}{" "}
                      {x.lessons.length === 1 ? "lesson" : "lessons"}
                    </span>
                  </div>
                </button>
              ))}
            </div>
            {!list.length && (
              <p>
                {loading
                  ? "Loading…"
                  : "No courses here yet. Create a course or change your search."}
              </p>
            )}
          </>
        )}
      </main>
    </>
  );
}
