declare const lucide: any, YT: any;
let S: any,
  page = "Dashboard",
  current = 0,
  mode = "Article",
  timer: any;
const $ = (s: string) => document.querySelector<any>(s),
  view = $("#view"),
  dlg = $("dialog");
const esc = (s: any = "") =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const icon = (n: string) => (n ? '<i data-lucide="' + n + '"></i>' : "");
const btn = (name: string, action: string, i = "", c = "") =>
  `<button type="button" class="${c}" onclick="${esc(action)}" aria-label="${esc(name || i)}">${icon(i)}${esc(name)}</button>`;
function toast(m: string) {
  let t = $("#toast");
  t.innerText = m;
  t.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (t.hidden = true), 4500);
}
function icons() {
  lucide.createIcons();
}
function modal(title: string, body: string) {
  dlg.innerHTML = `<div class="between"><h2>${esc(title)}</h2>${btn("", "dlg.close()", "x", "ghost")}</div><div class="stack">${body}</div><p id="error"></p>`;
  dlg.showModal();
  icons();
}
async function api(op: string, a: any = {}) {
  const r = await fetch("/api/" + op, {
    method: "POST",
    headers: {
      "X-Folio": "1",
      ...(a instanceof FormData ? {} : { "Content-Type": "application/json" }),
    },
    body: a instanceof FormData ? a : JSON.stringify(a),
  });
  if (r.status === 401) {
    modal(
      "Unlock Folio",
      form("unlock", field("password", "Password", "", "password"), "Sign in"),
    );
    throw Error("Password required");
  }
  const v = await r.json();
  if (!r.ok) throw Error(v.error);
  return v;
}
window.onunhandledrejection = (e) => {
  e.preventDefault();
  let m = e.reason.message;
  if (dlg.open && $("#error")) $("#error").innerText = m;
  else toast(m);
};
const save = (table: string, item: any) => api("save", { table, item });
async function removeItem(table: string, id: number) {
  if (confirm("Delete this item and its related records?")) {
    await api("delete", { table, id });
    await refresh();
  }
}
const field = (k: string, n: string, v: any = "", type = "text", attrs = "") =>
  `<label>${n}<input name="${k}" value="${esc(v)}" type="${type}" ${attrs}></label>`;
const area = (k: string, n: string, v = "") =>
  `<label>${n}<textarea name="${k}">${esc(v)}</textarea></label>`;
const pick = (k: string, n: string, options: any[], v: any = "", attrs = "") =>
  `<label>${n}<select name="${k}" ${attrs}>${options
    .map((o) => {
      let [key, name] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(key)}" ${key == v ? "selected" : ""}>${esc(name)}</option>`;
    })
    .join("")}</select></label>`;
const form = (action: string, html: string, label = "Save") =>
  `<form class="stack" onsubmit="event.preventDefault();submitForm(this,'${action}')">${html}<button class="primary">${label}</button></form>`;
async function submitForm(f: HTMLFormElement, action: string) {
  let data = new FormData(f),
    a: any = Object.fromEntries(data),
    b = f.querySelector("button.primary") as HTMLButtonElement;
  b.disabled = true;
  const caption = b.innerText;
  b.innerText = action === "chat" ? "Generating…" : "Working…";
  try {
    if (action === "unlock") await api("login", a);
    else if (action === "settings")
      await api("settings", { ...S.settings, ...a });
    else if (action === "course")
      await save("courses", { ...a, id: Number(a.id) || null });
    else if (await extraForm(action, a, data)) return;
    dlg.close();
    await refresh();
  } finally {
    b.disabled = false;
    b.innerText = caption;
  }
}
const course = (id: number) => S.courses.find((c) => c.id == id),
  lesson = (id: number) => S.lessons.find((l) => l.id == id),
  lessons = (id: number) => S.lessons.filter((l) => l.course == id),
  done = (l) => l.done || l.level === "Known";
function pct(id: number) {
  let ls = lessons(id);
  return ls.length ? Math.round((100 * ls.filter(done).length) / ls.length) : 0;
}
const day = (offset = 0) => {
  let d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toLocaleDateString("sv-SE");
};
const minutes = (n: number) =>
  n >= 60
    ? Math.floor(n / 60) + "h " + Math.round(n % 60) + "m"
    : Math.round(n) + "m";
const studied = (date: string) =>
  S.activity.filter((a) => a.date === date).reduce((s, a) => s + a.seconds, 0);
function streak() {
  let i = studied(day()) ? 0 : 1,
    n = 0;
  while (studied(day(-i++))) n++;
  return n;
}
const nav = {
  Dashboard: "layout-dashboard",
  "My courses": "library",
  "Study planner": "calendar-days",
  Roadmaps: "map",
  Notes: "notebook-pen",
  Quizzes: "list-checks",
  Analytics: "chart-no-axes-column",
  Bookmarks: "bookmark",
  Settings: "settings-2",
};
function go(p: string) {
  if (page === "Lesson" && position() != null)
    save("lessons", { id: current, position: position() });
  page = p;
  current = 0;
  dlg.close();
  render();
  window.scrollTo(0, 0);
}
async function refresh() {
  try {
    S = await api("state");
    render();
  } catch (e) {
    if (e.message !== "Password required") throw e;
  }
}
function render() {
  if (page !== "Lesson") player = null;
  let u = S.settings,
    name = u.name || "Neeraj";
  document.body.classList.toggle("dark", u.theme === "Dark");
  $("aside").innerHTML =
    `<div class="logo"><svg viewBox="0 0 36 36" fill="#f16a30"><path d="M2 8L18 1l16 7-16 7zM2 13l16 7 16-7v6l-16 7-16-7zM2 24l16 7 16-7v5l-16 7-16-7z"/></svg>Folio</div>` +
    Object.entries(nav)
      .map(
        ([p, i], k) =>
          (k === 0
            ? '<div class="label">Workspace</div>'
            : k === 4
              ? '<div class="label">Study tools</div>'
              : k === 8
                ? '<div class="grow"></div><hr>'
                : "") + btn(p, `go('${p}')`, i, page === p ? "active" : ""),
      )
      .join("") +
    (S.protected
      ? btn("Lock", "api('logout').then(()=>location.reload())", "lock")
      : "");
  $("aside").classList.remove("open");
  $("header").innerHTML =
    btn("", "$('aside').classList.toggle('open')", "menu", "mobile ghost") +
    `<button class="search" onclick="searchAll()">${icon("search")}<span class="desktop">Search courses, notes...</span><kbd>⌘ K</kbd></button><div class="grow"></div>` +
    btn("New course", "createCourse()", "plus", "primary") +
    btn("", "theme()", u.theme === "Dark" ? "sun" : "moon", "ghost") +
    btn(
      name
        .split(" ")
        .map((s) => s[0])
        .join("")
        .slice(0, 2)
        .toUpperCase(),
      "go('Settings')",
      "",
      "avatar",
    );
  view.innerHTML =
    page === "Dashboard"
      ? dashboard()
      : page === "My courses"
        ? libraryView()
        : otherView();
  icons();
}
async function theme() {
  await api("settings", {
    ...S.settings,
    theme: S.settings.theme === "Dark" ? "Light" : "Dark",
  });
  await refresh();
}
function stats() {
  return (
    '<div class="stats">' +
    [
      ["book-open", "Total courses", S.courses.length, "#fff0e3", "#ed692a"],
      [
        "clock-3",
        "Study time",
        minutes(S.activity.reduce((s, a) => s + a.seconds, 0) / 60),
        "#e8f2ff",
        "#417add",
      ],
      [
        "circle-check-big",
        "Completed",
        S.courses.filter((c) => pct(c.id) === 100).length,
        "#def5e9",
        "#208c65",
      ],
      ["flame", "Study streak", streak() + " days", "#ffebde", "#f15b26"],
    ]
      .map(
        ([i, n, v, b, c]) =>
          `<div class="card"><span class="icon" style="background:${b};color:${c}">${icon(i)}</span><div><small>${n}</small><b>${v}</b></div></div>`,
      )
      .join("") +
    "</div>"
  );
}
function week() {
  return (
    '<div class="week">' +
    Array.from({ length: 7 }, (_, i) => {
      let k = i - ((new Date().getDay() + 6) % 7);
      return `<div><small>${"MTWTFSS"[i]}</small><b class="${!k ? "primary" : studied(day(k)) ? "active" : "soft"}">${+day(k).slice(-2)}</b></div>`;
    }).join("") +
    "</div>"
  );
}
const empty = (i, n, p) =>
  `<div class="card empty"><span class="icon">${icon(i)}</span><h3>${n}</h3><p>${p}</p></div>`;
function dashboard() {
  let recent = [...S.lessons]
      .filter((l) => !l.pending)
      .filter((l) => l.seen)
      .sort((a, b) => b.seen - a.seen),
    next =
      recent.find((l) => !done(l)) ||
      S.lessons.find((l) => !l.pending && !done(l)),
    goal = S.settings.goal || 60;
  return (
    `<div class="between"><h1>Welcome back, ${esc((S.settings.name || "Neeraj").split(" ")[0])}!</h1><span class="row muted">${icon("calendar-days")}${new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</span></div>
 <div class="hero"><div><div class="label row">${icon("sparkles")} ${next ? "Up next" : "AI course builder"}</div><h2>${next ? esc(next.title.slice(0, 38)) : "Turn videos into courses"}</h2><p>${next ? esc(course(next.course).title) : "Transform YouTube videos and playlists into personalized lessons, notes, and quizzes."}</p>${next ? btn("Continue learning", "study(" + next.id + ")", "play", "black") : btn("Create your first course", "createCourse()", "plus", "black")}</div></div>${stats()}
 <div class="split"><div><div class="between"><h2>Continue learning</h2>${btn("View all", "go('My courses')", "arrow-right", "ghost accent")}</div><div class="stack">${
   [
     ...new Set(
       [...recent, ...S.lessons.filter((l) => !l.pending)].map((l) => l.course),
     ),
   ]
     .filter((id: any) => pct(id) < 100)
     .slice(0, 3)
     .map((id: any) => card(course(id)))
     .join("") ||
   empty(
     "book-open",
     "No courses in progress",
     "Courses you start will appear here.",
   )
 }</div></div><div><h2>Weekly activity</h2><div class="card">${week()}<hr><div class="between"><b>Daily goal</b><small>${Math.floor(studied(day()) / 60)} / ${goal} min</small></div><progress value="${studied(day()) / 60}" max="${goal}"></progress>${btn("Study planner", "go('Study planner')", "calendar-days", "ghost accent")}</div></div></div>` +
    jobs()
  );
}
function card(c) {
  let ls = lessons(c.id);
  let video = S.videos.find((v) => v.course === c.id);
  let thumb =
    video?.youtube &&
    /^[a-z0-9_-]{11}$/i.test(video.youtube) &&
    S.settings.privacy !== "Block network sources"
      ? '<img alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit" loading="lazy" src="https://i.ytimg.com/vi/' +
        video.youtube +
        '/hqdefault.jpg">'
      : "";
  return `<div class="card stack"><div class="cover">${thumb}</div><div><small>${esc(c.category)} · ${esc(c.difficulty)}</small><h3>${esc(c.title)}</h3><p>${esc(c.description)}</p><small>${ls.length} lessons · ${minutes(ls.reduce((s, l) => s + l.minutes, 0))} · ${pct(c.id)}%</small><progress value="${pct(c.id)}" max="100"></progress></div><div class="row">${btn("Open", "openCourse(" + c.id + ")", "arrow-up-right", "primary")}${btn("", "save('courses',{id:" + c.id + ",star:" + !c.star + "}).then(refresh)", "bookmark", c.star ? "active" : "ghost")}${btn("", "editCourse(" + c.id + ")", "pencil", "ghost")}${btn("", "removeItem('courses'," + c.id + ")", "trash-2", "ghost")}</div></div>`;
}
function editCourse(id) {
  let c = course(id);
  modal(
    "Edit course",
    form(
      "course",
      field("id", "", id, "hidden") +
        field("title", "Title", c.title, "text", "required") +
        field("category", "Category", c.category) +
        field("difficulty", "Difficulty", c.difficulty) +
        area("description", "Description", c.description),
    ),
  );
}
function libraryView() {
  return (
    "<h1>My courses</h1>" +
    jobs() +
    filters() +
    '<div id="catalog" class="grid">' +
    catalog() +
    "</div>"
  );
}
function searchAll() {
  modal(
    "Search",
    field(
      "query",
      "Search courses, lessons and notes",
      "",
      "search",
      'oninput="results(this.value)" autofocus',
    ) + '<div id="results" class="stack"></div>',
  );
  results("");
}
function results(q) {
  $("#results").innerHTML =
    ["courses", "lessons", "notes"]
      .flatMap((t) =>
        S[t]
          .filter((a) =>
            JSON.stringify(a).toLowerCase().includes(q.toLowerCase()),
          )
          .map((a) =>
            btn(
              a.title || a.text,
              t === "courses"
                ? "openCourse(" + a.id + ")"
                : "study(" + (a.lesson || a.id) + ")",
              t === "notes" ? "notebook" : "book",
            ),
          ),
      )
      .join("") || "No results";
  icons();
}
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "k") {
    e.preventDefault();
    searchAll();
  }
});
document.addEventListener("click", (e) => {
  if (!(e.target as Element).closest("aside,.mobile"))
    $("aside").classList.remove("open");
});
refresh();
function createCourse() {
  modal(
    "Create a course",
    form(
      "create",
      field("title", "Course title", "", "text", "required") +
        field("category", "Category", "General") +
        pick("difficulty", "Difficulty", [
          "Beginner",
          "Intermediate",
          "Advanced",
        ]) +
        area("urls", "YouTube video or playlist URLs, one per line") +
        area("text", "Or paste a transcript for the first source") +
        field("file", "Authorized transcript, audio or video", "", "file") +
        "<small>Use only sources you have permission to process. Pasted text takes priority. " +
        esc(
          S.settings.model ||
            "Transcript mode · extractive notes and recall quizzes. Enable Ollama in Settings for AI lessons.",
        ) +
        "</small>",
      "Generate course",
    ),
  );
}
function jobs() {
  return S.jobs
    .filter((j) => j.status !== "Ready")
    .map(
      (j) =>
        `<div class="card"><b>${esc(course(j.course).title)}</b><p>${esc(j.status)}</p>${j.status.startsWith("Failed") ? btn("Resume", "resumeJob(" + j.id + ")", "rotate-cw") : "<progress></progress>"}</div>`,
    )
    .join("");
}
function resumeJob(id) {
  modal(
    "Resume generation",
    form(
      "retry",
      field("id", "", id, "hidden") +
        field("file", "Optional replacement for failed source", "", "file"),
      "Retry",
    ),
  );
}
setInterval(async () => {
  if (
    S &&
    !dlg.open &&
    ["Dashboard", "My courses", "Outline"].includes(page) &&
    S.jobs.some((j) => !j.status.startsWith("Failed") && j.status !== "Ready")
  ) {
    let changes = await api("jobs");
    if (JSON.stringify(changes) !== JSON.stringify(S.jobs)) await refresh();
  }
}, 3000);
function openCourse(id) {
  dlg.close();
  if (page === "Lesson" && position() != null)
    save("lessons", { id: current, position: position() });
  current = id;
  page = "Outline";
  render();
  scrollTo(0, 0);
}
function outline() {
  let c = course(current),
    ls = lessons(current).filter((l) => !l.pending),
    next = ls.find((l) => !done(l));
  return `<div class="stack">${btn("My courses", "go('My courses')", "arrow-left", "ghost")}<h1>${esc(c.title)}</h1>${jobs()}<div class="card"><h3>Learning objectives</h3><p>${esc(c.objectives)}</p><h3>Prerequisites</h3><p>${esc(c.prerequisites)}</p><progress value="${pct(c.id)}" max="100"></progress></div><div class="row wrap">${next ? btn("Start next lesson", "study(" + next.id + ")", "play", "primary") : ""}${btn("Placement test", "quiz(" + c.id + ",0,true)", "list-checks")}${btn("Course exam", "quiz(" + c.id + ")", "graduation-cap")}${btn("Export", "exportCourse(" + c.id + ")", "download")}</div>${ls.map((l, i) => `<div class="card between"><div><small>${i + 1} · ${minutes(l.minutes)} · ${esc(l.level || "To Learn")} ${l.done ? "✓" : ""}</small><h3>${esc(l.title)}</h3><small>${esc(S.videos.find((v) => v.id == l.video)?.creator)}</small></div>${btn("Study", "study(" + l.id + ")", "arrow-right")}</div>`).join("")}</div>`;
}
let player: any,
  started = 0;
const stamp = (t) =>
  t == null
    ? ""
    : Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
function position() {
  return $("#local")?.currentTime ?? player?.getCurrentTime?.() ?? null;
}
async function study(id, t = null) {
  dlg.close();
  let l = lesson(id);
  if (l.pending) return toast("Lesson is still processing");
  l.seen = Date.now();
  await save("lessons", { id, seen: l.seen });
  page = "Lesson";
  current = id;
  mode = t != null ? "Video" : "Article";
  started = t ?? l.position ?? l.start ?? 0;
  render();
  scrollTo(0, 0);
}
function loadPlayer() {
  if (S.settings.privacy === "Block network sources") {
    toast("YouTube disabled in Settings");
    return;
  }
  if (page !== "Lesson" || mode !== "Video" || !$("#yt")) return;
  let v = S.videos.find((v) => v.id === lesson(current).video);
  if (!(window as any).YT?.Player) {
    (window as any).onYouTubeIframeAPIReady = loadPlayer;
    if (!$("#ytapi")) {
      let s = document.createElement("script");
      s.id = "ytapi";
      s.src = "https://www.youtube.com/iframe_api";
      document.head.append(s);
    }
    return;
  }
  player = new YT.Player("yt", {
    videoId: v.youtube,
    host: "https://www.youtube-nocookie.com",
    playerVars: { start: Math.floor(started), origin: location.origin },
    events: {
      onReady: (e) => e.target.setPlaybackRate(+S.settings.speed || 1),
    },
  });
}
function switchMode(m) {
  const note = $("[name=note]")?.value || "",
    tags = $("[name=tags]")?.value || "";
  started = position() ?? started;
  if (mode === "Video") save("lessons", { id: current, position: started });
  player = null;
  mode = m;
  render();
  $("[name=note]").value = note;
  $("[name=tags]").value = tags;
}
function lessonView() {
  player = null;
  let l = lesson(current),
    v = S.videos.find((v) => v.id === l.video),
    media =
      (v.youtube && S.settings.privacy !== "Block network sources") ||
      (v.file && !v.file.endsWith(".txt"));
  if (!media) mode = "Article";
  if (mode === "Video" && v.youtube) setTimeout(loadPlayer);
  return `<div class="stack">${btn(course(l.course).title, "openCourse(" + l.course + ")", "arrow-left", "ghost")}<h1>${esc(l.title)}</h1><div class="row wrap">${["Article", ...(media ? ["Video"] : [])].map((m) => btn(m, "switchMode('" + m + "')", m === "Article" ? "book-open" : "play", m === mode ? "active" : "")).join("")}${replaying ? btn("Resume quiz", "replaying=false;showQuestion()", "list-checks", "primary") : btn("Quiz", "quiz(" + l.course + "," + current + ")", "list-checks")}${btn("Study assistant", "assistantUI()", "sparkles")}${btn("Edit quiz", "editQuestions()", "pencil")}${btn("New questions", "regen(true)", "shuffle")}${btn("Regenerate", "regen()", "refresh-cw")}${btn(l.done ? "Completed" : "Mark complete", "completeLesson()", "check", "primary")}</div>
 <div class="split" style="margin-top:0"><div>${
   mode === "Video" && media
     ? v.youtube
       ? '<div id="yt"></div>'
       : `<video id="local" controls src="/media/${v.id}" onloadedmetadata="this.currentTime=started;this.playbackRate=+S.settings.speed||1"></video>`
     : `<article><small>${esc(l.model)} · ${minutes(l.minutes)} ${stamp(l.start)}</small>${Object.entries(
         l.article,
       )
         .map(
           ([k, v]) =>
             "<h3>" +
             esc(k) +
             "</h3>" +
             esc(typeof v === "object" ? JSON.stringify(v, null, 2) : v),
         )
         .join(
           "",
         )}<details><summary>Transcript</summary>${l.segments.map(([t, s]) => "\n" + (media && t != null ? btn(stamp(t), "study(" + l.id + "," + Number(t) + ")", "play", "ghost accent") : stamp(t)) + " " + esc(s)).join("")}</details></article>`
 }</div><div><div class="card stack"><h3>Lesson notes</h3>${area("note", "Write a note")}${field("tags", "Tags")}<div class="row wrap">${btn("Save note", "addNote(false)", "plus", "primary")}${btn("Bookmark", "addNote(true)", "bookmark")}</div></div><div id="lessonNotes" class="stack">${noteList(S.notes.filter((n) => n.lesson === current))}</div></div></div></div>`;
}
async function completeLesson() {
  let l = lesson(current);
  await save("lessons", { id: current, done: !l.done });
  S = await api("state");
  openCourse(l.course);
}
function editQuestions() {
  modal(
    "Review questions",
    lesson(current)
      .questions.map((q, i) =>
        btn(q.prompt, "editQuestion(" + i + ")", "pencil"),
      )
      .join(""),
  );
}
function editQuestion(i) {
  let q = lesson(current).questions[i];
  modal(
    "Edit question",
    form(
      "correct",
      field("lesson", "", current, "hidden") +
        field("index", "", i, "hidden") +
        area("prompt", "Question", q.prompt) +
        area(
          "options",
          "One option per line · leave blank for written answers",
          q.options.join("\n"),
        ) +
        area("answer", "Correct answer", q.answer) +
        area("explanation", "Explanation", q.explanation),
    ),
  );
}
async function regen(only = false) {
  if (
    confirm(
      only
        ? "Generate a replacement quiz?"
        : "Replace this article and quiz using the current model?",
    )
  ) {
    toast("Generating lesson…");
    await api("regenerate", { id: current, only });
    await refresh();
  }
}
setInterval(async () => {
  if (page === "Lesson" && !document.hidden) {
    let id = current,
      t = position();
    let a = { lesson: id, date: day(), seconds: 15 };
    await api("tick", { ...a, position: t });
    S.activity.push(a);
  }
}, 15000);
let replaying = false;
let Q: any[],
  index = 0,
  wrong: any[],
  placement = false,
  score = 0,
  attempt = "";
function mix(a: any[]) {
  let b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    let j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}
function quiz(cid, lid = 0, test = false, retry = null) {
  replaying = false;
  placement = test;
  score = index = 0;
  wrong = [];
  attempt = Date.now().toString();
  Q =
    retry ||
    mix(
      lessons(cid)
        .filter((l) => !lid || l.id === lid)
        .flatMap((l) => {
          let qs = mix(l.questions || []);
          return (test ? qs.slice(0, 2) : qs).map((q) => ({
            ...q,
            lesson: l.id,
          }));
        }),
    );
  if (!Q.length) return toast("Generate lessons first");
  showQuestion();
}
function showQuestion() {
  let q = Q[index];
  if (!q)
    return modal(
      "Score · " + score + " / " + Q.length,
      (placement
        ? [...new Set(Q.map((q) => q.lesson))]
            .map(
              (id) =>
                "<p>" +
                esc(lesson(id).title) +
                " · " +
                lesson(id).level +
                "</p>",
            )
            .join("")
        : "") +
        (wrong.length
          ? btn("Retry incorrect", "quiz(0,0,false,wrong)", "rotate-cw")
          : "") +
        btn(
          "View learning path",
          "openCourse(" + lesson(Q[0].lesson).course + ")",
          "arrow-right",
          "primary",
        ),
    );
  modal(
    (placement ? "Placement" : "Quiz") + " · " + (index + 1) + " / " + Q.length,
    "<small>" +
      esc(q.kind) +
      " · " +
      esc(q.difficulty) +
      "</small><h3>" +
      esc(q.prompt) +
      "</h3>" +
      form(
        "answer",
        q.options.length
          ? pick("answer", "Your answer", mix(q.options))
          : area("answer", "Your answer"),
        "Check answer",
      ),
  );
}
async function grade(answer) {
  let q = Q[index],
    l = lesson(q.lesson),
    correct =
      answer.trim().toLowerCase() === String(q.answer).trim().toLowerCase();
  if (!answer.trim()) throw Error("Enter an answer first");
  if (!q.options.length && !correct && S.settings.model)
    correct = (await api("grade", { answer, q })).correct === true;
  let a = {
    lesson: l.id,
    question: q,
    answer,
    correct,
    placement,
    attempt,
    date: day(),
  };
  await save("attempts", a);
  S.attempts.push(a);
  if (correct) score++;
  else wrong.push(q);
  if (placement && !Q.slice(index + 1).some((x) => x.lesson === l.id)) {
    let xs = S.attempts.filter(
      (x) => x.attempt === attempt && x.lesson === l.id,
    );
    l.level = xs.every((x) => x.correct)
      ? "Known"
      : xs.some((x) => x.correct)
        ? "Needs Revision"
        : "To Learn";
    await save("lessons", { id: l.id, level: l.level });
  }
  index++;
  modal(
    correct ? "Correct" : "Review this answer",
    "<b>" +
      esc(q.answer) +
      "</b><p>" +
      esc(q.explanation) +
      "</p>" +
      (!correct && q.time != null
        ? btn(
            "Review " + stamp(q.time),
            "replaying=true;study(" + l.id + "," + Number(q.time) + ")",
            "play",
          )
        : "") +
      btn(
        index < Q.length ? "Next question" : "Results",
        "showQuestion()",
        "arrow-right",
        "primary",
      ),
  );
}
function quizView() {
  return (
    '<h1>Quizzes</h1><div class="stack">' +
    S.courses
      .map(
        (c) =>
          '<div class="card"><h3>' +
          esc(c.title) +
          '</h3><div class="row wrap">' +
          btn("Exam", "quiz(" + c.id + ")") +
          btn("Placement", "quiz(" + c.id + ",0,true)") +
          lessons(c.id)
            .map((l) => btn(l.title, "quiz(" + c.id + "," + l.id + ")"))
            .join("") +
          "</div></div>",
      )
      .join("") +
    "<h2>Answer history</h2>" +
    S.attempts
      .slice()
      .reverse()
      .map(
        (a) =>
          '<div class="card">' +
          esc(a.date + " · " + a.question.prompt) +
          "<p>" +
          esc(a.answer) +
          " · " +
          (a.correct ? "Correct" : "Review · " + esc(a.question.answer)) +
          "</p></div>",
      )
      .join("") +
    "</div>"
  );
}
function filters() {
  return `<form id="filters" onsubmit="event.preventDefault()" class="row wrap" oninput="$('#catalog').innerHTML=catalog();icons()">${field("q", "Search title")}${pick("status", "Show", ["All", "In progress", "Completed", "Bookmarked", "Recent"])}${pick("category", "Category", ["All", ...new Set(S.courses.map((c) => c.category))])}${pick("difficulty", "Level", ["All", ...new Set(S.courses.map((c) => c.difficulty))])}${pick("length", "Duration", ["All", "Under 1h", "1–5h", "Over 5h"])}${pick("sort", "Sort", ["Newest", "Progress", "Last watched"])}<label>Import course<input type="file" accept=".json" onchange="importCourse(this)"></label></form><hr>`;
}
function catalog() {
  let a: any = $("#filters")
    ? Object.fromEntries(new FormData($("#filters")))
    : {
        q: "",
        category: "All",
        difficulty: "All",
        length: "All",
        status: "All",
      };
  let seen = (c) => Math.max(0, ...lessons(c.id).map((l) => l.seen || 0));
  return (
    [...S.courses]
      .reverse()
      .filter((c) => {
        let p = pct(c.id),
          m = lessons(c.id).reduce((n, l) => n + l.minutes, 0);
        return (
          c.title.toLowerCase().includes(a.q.toLowerCase()) &&
          ["difficulty", "category"].every(
            (k) => a[k] === "All" || c[k] === a[k],
          ) &&
          (a.length === "All" ||
            a.length ===
              (m < 60 ? "Under 1h" : m <= 300 ? "1–5h" : "Over 5h")) &&
          {
            All: true,
            Recent: S.courses.slice(-5).includes(c),
            Completed: p === 100,
            Bookmarked: c.star,
            "In progress": (seen(c) || p) && p < 100,
          }[a.status]
        );
      })
      .sort((x, y) =>
        a.sort === "Progress"
          ? pct(y.id) - pct(x.id)
          : a.sort === "Last watched"
            ? seen(y) - seen(x)
            : 0,
      )
      .map(card)
      .join("") ||
    empty(
      "library",
      "No matching courses",
      "Add a course or adjust the filters.",
    )
  );
}
function download(name, content) {
  let a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(new Blob([content]));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function exportCourse(id) {
  download(
    "course.json",
    JSON.stringify(
      {
        course: course(id),
        videos: S.videos.filter((v) => v.course === id),
        lessons: lessons(id),
      },
      null,
      2,
    ),
  );
}
async function importCourse(input) {
  await api("import", JSON.parse(await input.files[0].text()));
  await refresh();
}
async function addNote(bookmark) {
  let text = $("[name=note]").value.trim(),
    tags = $("[name=tags]").value;
  if (!text && !bookmark) return toast("Enter a note");
  await save("notes", {
    lesson: current,
    text: text || "Bookmark",
    tags,
    time: position(),
    bookmark,
  });
  S = await api("state");
  $("#lessonNotes").innerHTML = noteList(
    S.notes.filter((n) => n.lesson === current),
  );
  $("[name=note]").value = "";
  icons();
}
function noteList(ns) {
  return ns
    .sort((x, y) => Number(!!y.pin) - Number(!!x.pin) || y.id - x.id)
    .map(
      (n) =>
        `<div class="card"><small>${esc(course(lesson(n.lesson).course).title + " / " + lesson(n.lesson).title)}</small><article style="border:0;padding:10px 0">${esc(n.text)}</article><small>${esc(n.tags)}</small><div class="row wrap">${btn(stamp(n.time) || "Open", "study(" + n.lesson + "," + (n.time == null ? "null" : Number(n.time)) + ")", n.bookmark ? "bookmark" : "play", "ghost accent")}${btn("", "save('notes',{id:" + n.id + ",pin:" + !n.pin + "}).then(refresh)", "pin", n.pin ? "active" : "ghost")}${btn("", "editNote(" + n.id + ")", "pencil", "ghost")}${btn("", "removeItem('notes'," + n.id + ")", "trash-2", "ghost")}</div></div>`,
    )
    .join("");
}
function editNote(id) {
  let n = S.notes.find((n) => n.id === id);
  modal(
    "Edit note",
    form(
      "notes",
      field("id", "", id, "hidden") +
        area("text", "Note", n.text) +
        field("tags", "Tags", n.tags),
    ),
  );
}
function filteredNotes() {
  let q = $("#noteFilter")?.value.toLowerCase() || "";
  return S.notes.filter(
    (n) =>
      (page !== "Bookmarks" || n.bookmark) &&
      [
        n.text,
        n.tags,
        lesson(n.lesson).title,
        course(lesson(n.lesson).course).title,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q),
  );
}
function notesView() {
  return `<h1>${page}</h1><div class="row wrap">${field("q", "Search courses, lessons, notes or tags", "", "search", `id="noteFilter" oninput="$('#notes').innerHTML=noteList(filteredNotes());icons()"`)}${["md", "txt", "PDF"].map((x) => btn("Export " + x, "exportNotes('" + x + "')", "download", S.settings.format === x ? "active" : "")).join("")}</div><hr><div id="notes" class="stack">${noteList(filteredNotes()) || empty("notebook", "Nothing saved yet", "Write a note or bookmark a moment in a lesson.")}</div>`;
}
function exportNotes(format) {
  if (format === "PDF") return window.print();
  download(
    "notes." + format,
    filteredNotes()
      .map(
        (n) =>
          (format === "md" ? "## " : "") +
          course(lesson(n.lesson).course).title +
          " / " +
          lesson(n.lesson).title +
          " " +
          stamp(n.time) +
          "\n" +
          n.text +
          "\n" +
          n.tags,
      )
      .join("\n\n"),
  );
}
function accuracy(xs) {
  return xs.length
    ? Math.round((100 * xs.filter((x) => x.correct).length) / xs.length)
    : 0;
}
function strength(l) {
  let xs = S.attempts.filter((a) => a.lesson === l.id);
  return xs.length ? accuracy(xs) : 50;
}
function schedule() {
  let spent = S.plans
    .filter((p) => p.date === day())
    .reduce((s, p) => s + p.m, 0);
  let limit = Number(S.settings.goal) || 60,
    days: any = {},
    offset = 0;
  function allocate(l, type, duration, date = "") {
    let k = date
      ? Math.max(
          0,
          Math.round((Date.parse(date) - Date.parse(day())) / 86400000),
        )
      : offset;
    while (duration > 0) {
      let date = day(k),
        xs = (days[date] ??= []),
        space = limit - (k === 0 ? spent : 0) - xs.reduce((s, a) => s + a.m, 0);
      if (space <= 0) {
        k++;
        continue;
      }
      let m = Math.min(duration, space);
      xs.push({ l, type, m });
      duration -= m;
    }
    if (!date) offset = k;
  }
  let todo = S.lessons
    .filter(
      (l) =>
        !l.pending &&
        (!done(l) ||
          S.plans.some((p) => p.lesson === l.id && p.type === "Lesson")),
    )
    .sort((x, y) => strength(x) - strength(y));
  const remaining = (l, type, total) =>
    Math.max(
      0,
      total -
        S.plans
          .filter((p) => p.lesson === l.id && p.type === type)
          .reduce((s, p) => s + p.m, 0),
    );
  for (let l of todo.filter((l) => l.date && !done(l)))
    allocate(l, "Lesson", remaining(l, "Lesson", l.minutes), l.date);
  for (let l of todo) {
    if (!l.date && !done(l))
      allocate(l, "Lesson", remaining(l, "Lesson", l.minutes));
    allocate(l, "Quiz", remaining(l, "Quiz", 5), l.date);
    allocate(l, "Revision", remaining(l, "Revision", 5), l.date);
  }
  if (!days[day()]?.length) delete days[day()];
  return days;
}
function planner() {
  let days = schedule(),
    dates = Object.keys(days).sort();
  return (
    '<h1>Study planner</h1><div class="card">' +
    week() +
    "<hr>" +
    form(
      "settings",
      field(
        "goal",
        "Daily minutes · 30, 60, 90, 120 or custom",
        S.settings.goal || 60,
        "number",
        'min="1" required list="goals"',
      ) +
        '<datalist id="goals"><option>30</option><option>60</option><option>90</option><option>120</option></datalist>',
      "Update schedule",
    ) +
    "<hr><p>Today · " +
    minutes(studied(day()) / 60) +
    " studied · " +
    S.plans.filter((p) => p.date === day()).length +
    " sessions complete · Estimated finish " +
    (dates.at(-1) || "—") +
    '</p></div><hr><div class="grid">' +
    dates
      .map(
        (d) =>
          '<div class="card stack"><b>' +
          d +
          "</b>" +
          days[d]
            .map(
              ({ l, type, m }) =>
                "<div><small>" +
                type +
                " · " +
                m +
                ' min</small><div class="row">' +
                btn(
                  l.title,
                  type === "Quiz"
                    ? "quiz(" + l.course + "," + l.id + ")"
                    : "study(" + l.id + ")",
                  "",
                  "soft",
                ) +
                btn("", "moveLesson(" + l.id + ")", "calendar-days", "ghost") +
                btn(
                  "",
                  "finishSession(" +
                    l.id +
                    "," +
                    JSON.stringify(type) +
                    "," +
                    Number(m) +
                    ")",
                  "check",
                  "ghost accent",
                ) +
                "</div></div>",
            )
            .join("") +
          "</div>",
      )
      .join("") +
    "</div>"
  );
}
async function finishSession(id, type, m) {
  await save("plans", { lesson: id, type, m, date: day() });
  if (
    type === "Lesson" &&
    S.plans
      .filter((p) => p.lesson === id && p.type === type)
      .reduce((n, p) => n + p.m, 0) +
      m >=
      lesson(id).minutes
  )
    await save("lessons", { id, done: true });
  await refresh();
}
function moveLesson(id) {
  modal(
    "Move lesson",
    form(
      "lessons",
      field("id", "", id, "hidden") +
        field(
          "date",
          "Start date",
          lesson(id).date || day(),
          "date",
          'min="' + day() + '"',
        ),
    ),
  );
}
function stages(id) {
  return S.stages
    .filter((s) => s.roadmap === id)
    .sort((a, b) => a.order - b.order);
}
function mapEdit(id = 0) {
  let r = S.roadmaps.find((r) => r.id === id);
  modal(
    "Roadmap",
    form(
      "roadmaps",
      field("id", "", id, "hidden") +
        field("title", "Name", r?.title, "text", "required") +
        field("target", "Target date", r?.target, "date"),
    ),
  );
}
function stageEdit(r, id = 0) {
  let s = S.stages.find((s) => s.id === id);
  if (!S.courses.length) return toast("Create a course first");
  modal(
    "Stage",
    form(
      "stages",
      field("id", "", id, "hidden") +
        field("roadmap", "", r, "hidden") +
        field("order", "Sequence", s?.order ?? stages(r).length + 1, "number") +
        field("title", "Stage name", s?.title, "text", "required") +
        pick(
          "course",
          "Course",
          S.courses.map((c) => [c.id, c.title]),
          s?.course,
        ) +
        field("requires", "Prerequisites", s?.requires) +
        field("target", "Due date", s?.target, "date"),
    ),
  );
}
function mapData(id) {
  let r = S.roadmaps.find((r) => r.id === id);
  return [
    r.title + " · " + r.target,
    ...stages(id).map(
      (s, i) =>
        i +
        1 +
        ". " +
        s.title +
        " — " +
        course(s.course).title +
        " · " +
        pct(s.course) +
        "% · " +
        s.requires +
        " · " +
        s.target,
    ),
  ].join("\n");
}
async function share(id) {
  let r = await api("share", { id });
  modal(
    "Private link",
    "<p>Anyone with this link on this device can read the outline. Creating another link replaces this one.</p>" +
      field("link", "Read-only link", location.origin + "/share/" + r.token) +
      btn(
        "Revoke",
        "api('share',{id:" + id + ",revoke:true}).then(()=>dlg.close())",
      ),
  );
}
function roads() {
  return (
    '<div class="between"><h1>Roadmaps</h1>' +
    btn("New roadmap", "mapEdit()", "plus", "primary") +
    '</div><hr><div class="stack">' +
    S.roadmaps
      .map(
        (r) =>
          `<div class="card"><h2>${esc(r.title)}</h2><small>Target · ${esc(r.target)}</small><progress value="${stages(r.id).reduce((n, s) => n + pct(s.course), 0)}" max="${Math.max(1, 100 * stages(r.id).length)}"></progress>${stages(
            r.id,
          )
            .map(
              (s, i) =>
                `<div class="between"><div><h3>${i + 1}. ${esc(s.title)}</h3><p>${esc(course(s.course).title)} · ${pct(s.course)}% · ${esc(s.target)}</p><small>Requires · ${esc(s.requires)}</small></div><div>${btn("", "openCourse(" + s.course + ")", "arrow-right", "ghost")}${btn("", "stageEdit(" + r.id + "," + s.id + ")", "pencil", "ghost")}${btn("", "removeItem('stages'," + s.id + ")", "trash", "ghost")}</div></div><hr>`,
            )
            .join(
              "",
            )}<div class="row wrap">${btn("Add stage", "stageEdit(" + r.id + ")", "plus")}${btn("Edit", "mapEdit(" + r.id + ")")}${btn("Export", "download('roadmap.txt',mapData(" + r.id + "))")}${btn("Share", "share(" + r.id + ")", "link")}${btn("", "removeItem('roadmaps'," + r.id + ")", "trash", "ghost")}</div></div>`,
      )
      .join("") +
    "</div>"
  );
}
function assistantUI() {
  modal(
    "Study assistant",
    "<small>Check model output against the source. AI-generated examples and suggestions can contain errors.</small>" +
      form(
        "chat",
        pick("scope", "Use", ["Current lesson", "Whole course"]) +
          pick("task", "Activity", [
            "Ask a question",
            "Simplify with examples",
            "Flashcards",
            "Revision sheet",
            "Interview questions",
            "Coding exercises",
            "Practical project",
            "Mock exam",
            "Personal revision plan",
            "Summary",
            "Study guide",
            "Concept map as a text tree",
            "Recommend next topic",
          ]) +
          area("query", "Question or instructions"),
        "Generate",
      ) +
      "<small>Local Ollama · Source excerpts appear below each answer.</small>" +
      S.chats
        .filter((c) => c.lesson === current)
        .reverse()
        .map(
          (c) =>
            "<article><b>" +
            esc(c.task + " " + c.query) +
            "</b>\n" +
            esc(c.answer) +
            (c.cards || [])
              .map(
                (card) =>
                  '<details class="card"><summary>' +
                  esc(card.front) +
                  "</summary>" +
                  esc(card.back) +
                  "</details>",
              )
              .join("") +
            "<details><summary>Evidence</summary>" +
            esc(c.evidence) +
            "</details></article>",
        )
        .join(""),
  );
}
function analytics(n = 7) {
  let vals = Array.from({ length: n }, (_, i) => studied(day(i + 1 - n))),
    ls = S.lessons.filter((l) => !done(l));
  return `<h1>Analytics</h1>${stats()}<hr><div class="stack"><div class="card"><div class="between"><h2>Study activity</h2><div>${[7, 30].map((i) => btn(i + " days", "view.innerHTML=analytics(" + i + ");icons()", "", i === n ? "active" : "")).join("")}</div></div><div class="chart">${vals.map((v, i) => `<button aria-label="${day(i + 1 - n)}" title="${day(i + 1 - n)} · ${v}s" class="bar" style="height:${Math.max(3, (148 * v) / Math.max(1, ...vals))}px" onclick="toast(this.title)"></button>`).join("")}</div><div class="between"><small>${day(1 - n)}</small><small>Today</small></div></div><div class="card"><h2>Course progress</h2><p>${S.lessons.length - ls.length} lessons completed or known · ${ls.length} remaining · ${minutes(ls.reduce((s, l) => s + l.minutes, 0))} left</p>${S.courses.map((c) => esc(c.title) + " · " + pct(c.id) + '%<progress max="100" value="' + pct(c.id) + '"></progress>').join("")}</div><div class="card stack"><h2>Quiz accuracy · ${accuracy(S.attempts)}%</h2><small>Weakest to strongest</small>${S.lessons
    .filter((l) => S.attempts.some((a) => a.lesson === l.id))
    .sort((a, b) => strength(a) - strength(b))
    .map((l) =>
      btn(
        l.title + " · " + strength(l) + "%",
        "quiz(" + l.course + "," + l.id + ")",
      ),
    )
    .join("")}</div></div>`;
}
async function localModels() {
  const models = await api("models");
  if ($("#models"))
    $("#models").innerHTML = models
      .map((name) => '<option value="' + esc(name) + '"></option>')
      .join("");
  if ($("#modelInfo"))
    $("#modelInfo").innerText = models.length
      ? "Installed locally · " + models.join(", ")
      : "No local models detected. Install Ollama, run ollama serve and ollama pull qwen2.5:7b, then enter the model name.";
}
function preferences() {
  localModels();
  let u = S.settings;
  return (
    '<h1>Settings</h1><div class="grid"><div class="card">' +
    form(
      "settings",
      field("name", "Display name", u.name || "Neeraj") +
        pick("theme", "Theme", ["Light", "Dark"], u.theme) +
        field("language", "Caption and AI language code", u.language || "en") +
        field(
          "goal",
          "Daily minutes",
          u.goal || 60,
          "number",
          "min=1 required",
        ) +
        pick(
          "speed",
          "Playback speed",
          [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2],
          u.speed,
        ) +
        pick("format", "Preferred export", ["md", "txt", "PDF"], u.format) +
        field(
          "password",
          "New local password · leave blank to keep",
          "",
          "password",
          "minlength=10",
        ) +
        field(
          "model",
          "Ollama local model · blank for transcript mode",
          u.model,
          "text",
          'list="models"',
        ) +
        '<datalist id="models"></datalist><small id="modelInfo">Checking Ollama…</small>' +
        field(
          "temperature",
          "Temperature",
          u.temperature ?? 0.3,
          "number",
          "min=0 max=2 step=0.1",
        ) +
        pick(
          "privacy",
          "YouTube access",
          ["Allow requested videos", "Block network sources"],
          u.privacy,
        ),
    ) +
    '</div><div><div class="card stack"><h2>Storage and privacy</h2><p>' +
    S.courses.length +
    " courses · " +
    S.notes.length +
    " notes · " +
    (S.bytes / 1048576).toFixed(2) +
    " MB on disk</p><p>Access is limited to this computer. " +
    (S.protected
      ? "Password enabled."
      : "Set a password to protect local access.") +
    "</p>" +
    btn(
      "Export personal data",
      "download('folio.json',JSON.stringify(S))",
      "download",
    ) +
    '<a href="/api/backup">Download database snapshot</a><a href="/api/archive">Backup with uploaded files</a><label>Restore Folio ZIP<input type="file" accept=".zip" onchange="restore(this)"></label>' +
    btn("Clean unused uploads", "api('cleanup').then(refresh)", "trash") +
    "</div></div></div>"
  );
}
async function restore(input) {
  if (confirm("Replace current learning data with this trusted backup?")) {
    let f = new FormData();
    f.append("file", input.files[0]);
    await api("restore", f);
    await refresh();
  }
}
function otherView() {
  switch (page) {
    case "Settings":
      return preferences();
    case "Lesson":
      return lessonView();
    case "Outline":
      return outline();
    case "Study planner":
      return planner();
    case "Roadmaps":
      return roads();
    case "Quizzes":
      return quizView();
    case "Analytics":
      return analytics();
    default:
      return notesView();
  }
}
async function extraForm(action, a, data) {
  if (action === "correct") {
    await api("correct", a);
    S = await api("state");
    editQuestions();
    return true;
  }
  if (["retry", "create"].includes(action)) {
    await api(action, data);
    page = "My courses";
  } else if (action === "answer") {
    await grade(a.answer);
    return true;
  } else if (action === "chat") {
    await api("chat", { ...a, lesson: current });
    S = await api("state");
    assistantUI();
    return true;
  } else {
    for (let k of ["id", "roadmap", "course", "order"])
      if (k in a) a[k] = +a[k] || null;
    await save(action, a);
  }
  return false;
}
