import os, sqlite3, json, secrets, time, threading, logging, tempfile, collections
from pathlib import Path
from flask import Flask, request, session, abort, send_file, jsonify
from werkzeug.security import generate_password_hash, check_password_hash
from waitress import serve

os.umask(0o077)
root = Path(os.getenv("FOLIO_DATA", "data"))
root.mkdir(exist_ok=True)
db = root / "folio.db"
app = Flask(__name__)
app.config.update(
    SECRET_KEY=secrets.token_bytes(32),
    SESSION_COOKIE_SAMESITE="Strict",
    MAX_CONTENT_LENGTH=2**31,
    TRUSTED_HOSTS=["localhost", "127.0.0.1"],
)
tables = "courses videos lessons jobs notes attempts chats activity plans roadmaps stages".split()
from contextlib import contextmanager


@contextmanager
def connect():
    d = sqlite3.connect(db, timeout=30)
    d.row_factory = sqlite3.Row
    d.execute("pragma foreign_keys=on")
    try:
        with d:
            yield d
    finally:
        d.close()


with connect() as d:
    for version in (1, 2):
        if d.execute("pragma user_version").fetchone()[0] < version:
            d.executescript(
                "BEGIN;" + Path(f"{version:03d}.sql").read_text() + "COMMIT;"
            )
    cols = {
        t: [r[1] for r in d.execute("pragma table_info(" + t + ")")] for t in tables
    }


def rows(d, t, where="", args=()):
    return [
        {**json.loads(r["data"]), **{k: r[k] for k in cols[t] if k != "data"}}
        for r in d.execute("select * from " + t + " " + where, args)
    ]


def get(d, t, i):
    a = rows(d, t, "where id=?", (i,))
    if not a:
        raise ValueError("Item no longer exists")
    return a[0]


def save(d, t, a):
    keys = cols[t]
    values = [a.get(k) for k in keys[:-1]] + [
        json.dumps({k: v for k, v in a.items() if k not in keys})
    ]
    updates = ",".join(f"{key}=excluded.{key}" for key in keys[1:])
    return d.execute(
        f"insert into {t} values ({','.join('?' for k in keys)}) on conflict(id) do update set {updates} returning id",
        values,
    ).fetchone()[0]


def settings(d):
    return json.loads(d.execute("select settings from users").fetchone()[0])


def state(d):
    return {
        **{t: rows(d, t) for t in tables},
        "settings": settings(d),
        "bytes": sum(f.stat().st_size for f in root.iterdir()),
        "protected": bool(password(d)),
    }


def password(d):
    return d.execute("select password from users").fetchone()[0]


@app.get("/")
def home():
    return app.send_static_file("index.html")


hits = collections.deque()
limit_lock = threading.Lock()


@app.before_request
def guard():
    if request.method == "POST":
        if request.headers.get("X-Folio") != "1":
            abort(403)
        now = time.time()
        with limit_lock:
            while hits and hits[0] < now - 60:
                hits.popleft()
            if len(hits) > 300:
                abort(429)
            hits.append(now)
    if request.path.startswith(("/api", "/media")):
        with connect() as d:
            p = password(d)
            if p and session.get("key") != proof(p) and request.path != "/api/login":
                abort(401)


@app.after_request
def headers(r):
    r.headers.update(
        {
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "Cache-Control": "no-store",
        }
    )
    return r


@app.errorhandler(Exception)
def error(e):
    if getattr(e, "code", 500) >= 500:
        logging.exception("Request failed")
    return jsonify(error=str(e)), getattr(e, "code", 400)


@app.post("/api/<op>")
def api(op):
    a = request.get_json(silent=True) or {}
    t = a.get("table")
    with connect() as d:
        if op == "state":
            return state(d)
        if op == "tick":
            d.execute("begin immediate")
            previous = rows(
                d,
                "activity",
                "where lesson=? and json_extract(data,'$.date')=? limit 1",
                (a["lesson"], a["date"]),
            )
            record = (
                previous[0]
                if previous
                else dict(lesson=a["lesson"], date=a["date"], seconds=0)
            )
            record["seconds"] += 15
            save(d, "activity", record)
            if a.get("position") != None:
                item = get(d, "lessons", a["lesson"])
                item["position"] = float(a["position"])
                save(d, "lessons", item)
            return {}
        if op == "jobs":
            return jsonify(rows(d, "jobs"))
        if op == "login":
            if not password(d) or not check_password_hash(password(d), a["password"]):
                time.sleep(1)
                abort(401)
            session["key"] = proof(password(d))
        elif op == "logout":
            session.clear()
        elif op == "settings":
            if not 1 <= float(a.get("goal", 60)) <= 1000000:
                abort(400)
            p = a.pop("password", "")
            if p:
                if len(p) < 10:
                    raise ValueError("Use at least ten characters")
                hashed = generate_password_hash(p)
                session["key"] = proof(hashed)
                d.execute("update users set password=?", (hashed,))
            d.execute("update users set settings=?", (json.dumps(a),))
        elif op == "save" and t in tables and t != "jobs":
            item = a["item"]
            if t in ("lessons", "courses", "videos") and not item.get("id"):
                abort(400)
            if t == "videos":
                abort(400)
            for k in cols[t][:-1]:
                if item.get(k) != None and type(item[k]) != int:
                    abort(400)
            if t == "lessons" and set(item) - {
                "id",
                "seen",
                "date",
                "level",
                "position",
                "done",
            }:
                abort(400)
            if item.get("id"):
                item = {**get(d, t, item["id"]), **item}
            return jsonify(save(d, t, item))
        elif op == "delete" and t in tables:
            d.execute("delete from " + t + " where id=?", (a["id"],))
        else:
            return extension(d, op, a)
    return {}


import worker, engine, sys


def extension(d, op, a):
    if op in ["create", "retry"]:
        f = request.form
        if op == "create":
            urls = f.get("urls", "").split()
            if not f.get("title", "").strip():
                raise ValueError("Add a course title")
            for url in urls:
                engine.youtube(url, validate_only=True)
            if urls and settings(d).get("privacy") == "Block network sources":
                raise ValueError("YouTube disabled in Settings")
            if (
                not urls
                and not request.files.get("file")
                and not f.get("text", "").strip()
            ):
                raise ValueError("Add a source first")
            cid = save(
                d,
                "courses",
                dict(
                    title=f["title"], category=f["category"], difficulty=f["difficulty"]
                ),
            )
            j = dict(course=cid, urls=urls, files={}, index=0)
        else:
            j = get(d, "jobs", int(f["id"]))
            if not j["status"].startswith("Failed"):
                abort(409)
        file = worker.upload(root, request.files.get("file"))
        if f.get("text", "").strip():
            file = secrets.token_hex(20) + ".txt"
            (root / file).write_text(f["text"])
        if file:
            j["files"][str(j["index"])] = file
        j["status"] = "Queued"
        jid = save(d, "jobs", j)
        d.commit()
        worker.pool.submit(worker.run, jid)
        return {}
    if op == "regenerate":
        l = get(d, "lessons", a["id"])
        result = engine.generate(l["segments"], settings(d))
        if a.get("only"):
            result = {"questions": result["questions"]}
        save(d, "lessons", {**get(d, "lessons", l["id"]), **result})
        return {}
    return advanced(d, op, a)


import zipfile, re, hashlib, html


def proof(p):
    return hashlib.sha256(p.encode()).hexdigest()


def filename(name):
    if not isinstance(name, str) or not re.fullmatch(
        "[0-9a-f]{40}\\.(txt|mp4|mp3|webm|wav|m4a|mov|ogg)", name
    ):
        raise ValueError("Invalid media name")
    return root / name


def used(d):
    return {v["file"] for v in rows(d, "videos") if v.get("file")} | {
        f for j in rows(d, "jobs") for f in j["files"].values()
    }


@app.get("/media/<int:i>")
def media(i):
    with connect() as d:
        return send_file(
            filename(get(d, "videos", i)["file"]).resolve(), conditional=True
        )


@app.get("/share/<token>")
def shared(token):
    with connect() as d:
        for r in rows(d, "roadmaps"):
            if r.get("token") == token:
                ss = sorted(
                    rows(d, "stages", "where roadmap=?", (r["id"],)),
                    key=lambda s: s["order"],
                )
                return (
                    "<h1>"
                    + html.escape(r["title"])
                    + "</h1><ol>"
                    + "".join(
                        "<li>"
                        + html.escape(
                            s["title"]
                            + " — "
                            + get(d, "courses", s["course"])["title"]
                            + " · "
                            + s["target"]
                        )
                        + "</li>"
                        for s in ss
                    )
                    + "</ol>"
                )
    abort(404)


@app.get("/api/backup")
@app.get("/api/archive")
def backup():
    tmp = tempfile.TemporaryFile()
    with connect() as d:
        if request.path.endswith("backup"):
            tmp.write(d.serialize())
            name = "folio.db"
        else:
            name = "folio.zip"
            with zipfile.ZipFile(tmp, "w") as z:
                z.writestr("state.json", json.dumps(state(d)))
                for f in used(d):
                    z.write(filename(f), f)
    tmp.seek(0)
    return send_file(tmp, as_attachment=True, download_name=name)


def validate(t, r):
    for k in cols[t][:-1]:
        if type(r.get(k)) != int or r[k] <= 0:
            raise ValueError("Invalid record ID")
    if t == "lessons" and (
        not isinstance(r.get("minutes"), int) or not 0 <= r["minutes"] <= 100000
    ):
        raise ValueError("Invalid lesson")
    if t == "videos" and r.get("file"):
        filename(r["file"])


def advanced(d, op, a):
    if op == "models":
        try:
            http = engine.requests.Session()
            http.trust_env = False
            models = http.get(
                "http://127.0.0.1:11434/api/tags", timeout=2, allow_redirects=False
            ).json()["models"]
            return jsonify(
                [
                    m["name"]
                    for m in models
                    if "cloud" not in m["name"].lower() and not m.get("remote_host")
                ]
            )
        except (engine.requests.RequestException, KeyError):
            return jsonify([])
    if op == "cleanup":
        known = used(d)
        for p in root.iterdir():
            if re.fullmatch("[a-f0-9]{40}\\.\\w+", p.name) and p.name not in known:
                p.unlink()
        return {}
    if op == "share":
        r = get(d, "roadmaps", a["id"])
        r["token"] = None if a.get("revoke") else secrets.token_urlsafe(30)
        save(d, "roadmaps", r)
        return dict(token=r["token"])
    if op == "restore":
        if any(
            not j["status"].startswith(("Failed", "Ready")) for j in rows(d, "jobs")
        ):
            raise ValueError("Wait for generation to finish")
        with zipfile.ZipFile(request.files["file"]) as z:
            obj = json.loads(z.read("state.json"))
            for t in reversed(tables):
                d.execute("delete from " + t)
            for t in tables:
                for r in obj[t]:
                    validate(t, r)
                    if t == "roadmaps":
                        r.pop("token", None)
                    save(d, t, r)
            u = obj["settings"]
            if not 1 <= float(u.get("goal", 60)) <= 1e6:
                raise ValueError("Invalid goal")
            d.execute("update users set settings=?", (json.dumps(u),))
            import shutil

            for f in used(d):
                path = filename(f)
                if not path.exists():
                    with z.open(f) as src, tempfile.NamedTemporaryFile(
                        dir=root, delete=False
                    ) as out:
                        shutil.copyfileobj(src, out)
                    os.rename(out.name, path)
        return {}
    if op == "import":
        c = a["course"]
        c.pop("id", None)
        if not isinstance(c.get("title"), str):
            abort(400)
        cid = save(d, "courses", c)
        mapping = {}
        for v in a["videos"]:
            validate("videos", v)
            v["course"] = cid
            v["file"] = None
            old = v.pop("id")
            mapping[old] = save(d, "videos", v)
        for l in a["lessons"]:
            validate("lessons", l)
            l.pop("id")
            l.update(course=cid, video=mapping[l["video"]])
            save(d, "lessons", l)
        return {}
    if op == "correct":
        l = get(d, "lessons", int(a["lesson"]))
        q = l["questions"][int(a["index"])]
        options = [x.strip() for x in a["options"].splitlines() if x.strip()]
        if not a["answer"].strip() or not a["prompt"].strip():
            raise ValueError("Enter a question and answer")
        if options and (len(set(options)) < 2 or a["answer"].strip() not in options):
            raise ValueError(
                "Include at least two options and match one with the answer"
            )
        q.update(
            prompt=a["prompt"],
            options=options,
            answer=a["answer"].strip(),
            explanation=a["explanation"],
        )
        save(d, "lessons", l)
        return {}
    if op == "grade":
        return engine.ask(
            settings(d),
            'Grade semantic equivalence. Return JSON {"correct":boolean}. Data: '
            + json.dumps(a),
            engine.obj(correct={"type": "boolean"}),
        )
    if op == "chat":
        l = get(d, "lessons", a["lesson"])
        ls = (
            [l]
            if a["scope"] == "Current lesson"
            else rows(d, "lessons", "where course=?", (l["course"],))
        )
        parts = [
            x["title"]
            + " "
            + str(x.get("level", ""))
            + " "
            + " ".join(s for _, s in x["segments"])
            for x in ls
        ]
        u = settings(d)
        query = a["query"]
        task = a["task"]
        if len("".join(parts)) > 12000:
            if task == "Ask a question":
                terms = set(re.findall(r"\w{3,}", query.lower()))
                parts = sorted(
                    parts, key=lambda p: -len(terms.intersection(p.lower().split()))
                )[:3]
            else:
                parts = [
                    engine.ask(
                        u,
                        "Condense the following for "
                        + task
                        + " in under 100 words: "
                        + p,
                    )
                    for p in parts
                ]
                while len("".join(parts)) > 15000:
                    summary = " ".join(parts)
                    parts = [
                        engine.ask(
                            u, "Summarize in 150 words: " + summary[i : i + 10000]
                        )
                        for i in range(0, len(summary), 10000)
                    ]
                    if len("".join(parts)) >= len(summary):
                        raise ValueError("Model did not condense source")
        a["evidence"] = "\n".join(parts)
        if task in ["Personal revision plan", "Recommend next topic"]:
            results = rows(d, "attempts")
            query += "\nStudy data: " + json.dumps(
                [
                    {
                        "lesson": x["title"],
                        "completed": x.get("done", False),
                        "correct": sum(
                            y["correct"] for y in results if y["lesson"] == x["id"]
                        ),
                        "attempted": sum(y["lesson"] == x["id"] for y in results),
                    }
                    for x in ls
                ]
            )
        if task == "Flashcards":
            cards = engine.ask(
                u,
                "Create concise recall flashcards from this source. "
                + query
                + "\n"
                + a["evidence"],
                engine.obj(
                    cards=dict(
                        type="array",
                        minItems=3,
                        maxItems=8,
                        items=engine.obj(front=engine.string, back=engine.string),
                    )
                ),
            )["cards"]
            a["cards"] = cards
            a["answer"] = "Select a question to reveal its answer."
            save(d, "chats", a)
            return {}
        a["answer"] = engine.ask(
            u,
            "Say when unsupported. Separate source claims from AI additions. "
            + task
            + " "
            + query
            + "\nSource material or condensed notes:\n"
            + a["evidence"],
        )
        save(d, "chats", a)
        return {}
    abort(404)


if __name__ == "__main__":
    sys.modules["app"] = sys.modules[__name__]
    with connect() as d:
        for j in rows(d, "jobs"):
            if not j["status"].startswith(("Ready", "Failed")):
                worker.pool.submit(worker.run, j["id"])
    serve(
        app,
        host="127.0.0.1",
        port=int(os.getenv("PORT", "8787")),
        max_request_body_size=2**31,
    )
