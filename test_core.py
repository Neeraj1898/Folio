import os, tempfile, io, time, unittest

sandbox = tempfile.TemporaryDirectory()
os.environ["FOLIO_DATA"] = sandbox.name
import app, engine


class Tests(unittest.TestCase):
    def setUp(self):
        self.client = app.app.test_client()
        with app.connect() as d:
            d.execute("delete from courses")
            d.execute("update users set password=null,settings='{}'")

    def post(self, name, payload=None, **kw):
        r = self.client.post(
            "/api/" + name, headers={"X-Folio": "1"}, **(kw or dict(json=payload or {}))
        )
        self.assertEqual(r.status_code, 200, r.data)
        return r.json

    def test_parse(self):
        self.assertEqual(
            engine.parse("1\n00:01:12,200 --> 00:01:15,500\nHello"), [(72.2, "Hello")]
        )
        self.assertEqual(
            engine.youtube("https://youtu.be/abcdefghijk"), ["abcdefghijk"]
        )
        with self.assertRaises(ValueError):
            engine.youtube("https://youtube.com.example.org/watch?v=abcdefghijk")
        self.assertGreater(len(list(engine.chunks([(None, "word " * 4000)]))), 3)
        self.assertIsNone(
            engine.generate([(None, "Untimed passage")], {})["questions"][0]["time"]
        )

    def test_login(self):
        self.assertEqual(self.client.post("/api/state").status_code, 403)
        a = dict(password="test-password-123")
        self.post("settings", a)
        self.post("logout")
        self.assertEqual(self.client.get("/api/backup").status_code, 401)
        self.post("login", a)
        self.assertTrue(self.post("state")["protected"])

    def test_playlist_resume(self):
        from unittest.mock import patch

        def finished():
            for _ in range(250):
                state = self.post("state")
                if state["jobs"][0]["status"].startswith(("Ready", "Failed")):
                    return state
                time.sleep(0.02)
            self.fail("worker timed out")

        with patch(
            "worker.youtube", return_value=["abcdefghijk", "lmnopqrstuv"]
        ), patch(
            "worker.source",
            side_effect=[
                ({}, [(4, "First source")]),
                ValueError("No captions"),
                ({}, [(25, "Second source")]),
            ],
        ) as fetch:
            with self.assertLogs(level="ERROR"):
                self.post(
                    "create",
                    data=dict(
                        title="List",
                        category="Test",
                        difficulty="Test",
                        urls="https://www.youtube.com/playlist?list=PLabcdefghijk",
                    ),
                )
                first = finished()
            self.assertEqual(len(first["lessons"]), 1)
            self.post(
                "retry",
                data=dict(
                    id=first["jobs"][0]["id"],
                    file=(io.BytesIO(b"Second source"), "lesson.txt"),
                ),
            )
            last = finished()
            self.assertEqual(len(last["lessons"]), 2)
            self.assertEqual(last["lessons"][0], first["lessons"][0])
            self.assertEqual(fetch.call_count, 3)
            self.assertEqual(last["lessons"][1]["start"], 25)

    def test_workflow(self):
        self.post(
            "create",
            data=dict(
                title="test",
                category="A",
                difficulty="B",
                text="00:42 Parallel lines never meet. Geometry describes shapes.",
            ),
        )
        for _ in range(100):
            state = self.post("state")
            if state["jobs"][0]["status"] == "Ready":
                break
            time.sleep(0.02)
        l = state["lessons"][0]
        self.assertEqual(l["questions"][0]["time"], 42)
        self.post("regenerate", dict(id=l["id"]))
        self.post(
            "save", dict(table="notes", item=dict(lesson=l["id"], text="remember"))
        )
        with self.client.get("/api/archive") as r:
            snap = r.data
        with self.client.get("/api/backup") as r:
            self.assertTrue(r.data.startswith(b"SQLite format"))
        self.post("delete", dict(table="courses", id=l["course"]))
        self.assertFalse(self.post("state")["notes"])
        self.post("cleanup")
        self.post("restore", data={"file": (io.BytesIO(snap), "backup.zip")})
        self.assertEqual(self.post("state")["notes"][0]["text"], "remember")
        self.post(
            "import",
            dict(course=state["courses"][0], lessons=[l], videos=state["videos"]),
        )
        self.assertEqual(len(self.post("state")["lessons"]), 2)


if __name__ == "__main__":
    unittest.main()
