"""Optional end-to-end smoke test using a real local model."""

import os, tempfile

tmp = tempfile.TemporaryDirectory()
os.environ["FOLIO_DATA"] = tmp.name
import app, engine

model = "qwen2.5:0.5b"
with app.connect() as d:
    d.execute("update users set settings=?", (app.json.dumps(dict(model=model)),))
    cid = app.save(d, "courses", dict(title="Geometry"))
    vid = app.save(d, "videos", dict(course=cid))
    lesson = engine.generate(
        [
            [12, "A triangle has three sides and three angles."],
            [
                23,
                "The interior angles of a triangle on a flat surface add up to 180 degrees.",
            ],
        ],
        dict(model=model),
    )
    print(lesson["title"], lesson["questions"], flush=True)
    assert len(lesson["questions"]) == 5
    assert all(q["time"] in [12, 23, None] for q in lesson["questions"])
    lid = app.save(d, "lessons", dict(course=cid, video=vid, **lesson))
client = app.app.test_client()
res = client.post(
    "/api/chat",
    headers={"X-Folio": "1"},
    json=dict(lesson=lid, scope="Current lesson", task="Flashcards", query=""),
)
assert res.status_code == 200, res.data
with app.connect() as d:
    print(d.execute("select count(*) from flashcards").fetchone()[0], "cards")
