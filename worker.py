from engine import *
from concurrent.futures import ThreadPoolExecutor
import logging, secrets

pool = ThreadPoolExecutor(1)


def run(jid):
    from app import connect, get, save, settings, rows, root

    with connect() as d:
        j = get(d, "jobs", jid)

        def update(status):
            j["status"] = status
            if get(d, "jobs", jid)["course"] != j["course"]:
                raise ValueError("Deleted")
            save(d, "jobs", j)
            d.commit()

        try:
            update("Reading sources")
            u = settings(d)
            if j["urls"] and u.get("privacy") == "Block network sources":
                raise ValueError("YouTube disabled in Settings")
            if not j.get("ids"):
                j["ids"] = (
                    [v for url in j["urls"] for v in youtube(url)]
                    if j["urls"]
                    else [""]
                )
                if not j["ids"]:
                    raise ValueError("Empty playlist")
            cid = j["course"]
            for i, v in enumerate(j["ids"]):
                update(f"Source {i+1} of {len(j['ids'])}")
                video = next(
                    (
                        r
                        for r in rows(d, "videos", "where course=?", (cid,))
                        if r["position"] == i
                    ),
                    None,
                )
                if not video:
                    j["index"] = i
                    update(j["status"])
                    file = j.get("files", {}).get(str(i))
                    meta, segments = source(
                        v, root / file if file else None, u.get("language", "en")
                    )
                    vid = save(
                        d,
                        "videos",
                        dict(course=cid, position=i, youtube=v, file=file, **meta),
                    )
                    video = get(d, "videos", vid)
                    for part in chunks(segments):
                        save(
                            d,
                            "lessons",
                            dict(
                                course=cid,
                                video=vid,
                                segments=part,
                                pending=True,
                                title="Processing",
                                minutes=0,
                            ),
                        )
                    d.commit()
                parts = rows(d, "lessons", "where video=?", (video["id"],))
                for k, l in enumerate(parts):
                    if l.get("pending"):
                        update(
                            f"Video {i+1}/{len(j['ids'])} · Lesson {k+1}/{len(parts)}"
                        )
                        generated = generate(l["segments"], u)
                        save(
                            d,
                            "lessons",
                            {
                                **get(d, "lessons", l["id"]),
                                **generated,
                                "pending": False,
                            },
                        )
                        d.commit()
            c = get(d, "courses", cid)
            ls = rows(d, "lessons", "where course=?", (cid,))
            c["description"] = str(ls[0]["article"].get("Summary", ""))[:210]
            c["objectives"] = " • ".join(
                str(l["article"].get("Objectives", l["title"])) for l in ls
            )
            c["prerequisites"] = str(
                ls[0]["article"].get("Prerequisites", "No prerequisites extracted")
            )
            save(d, "courses", c)
            update("Ready")
        except Exception as e:
            logging.exception("Generation failed")
            d.rollback()
            if rows(d, "jobs", "where id=?", (jid,)):
                update("Failed: " + str(e)[:500])


def upload(root, f):
    if not f:
        return None
    ext = Path(f.filename).suffix.lower()
    if ext in [".vtt", ".srt", ".txt", ".md"]:
        ext = ".txt"
    if ext not in [".txt", ".mp3", ".wav", ".mp4", ".webm", ".m4a", ".mov", ".ogg"]:
        raise ValueError("Unsupported file")
    name = secrets.token_hex(20) + ext
    f.save(root / name)
    return name
