import {
  parts,
  extract,
  libraryParts,
  transcript,
  seconds,
} from "../app/study";
import assert from "node:assert/strict";
for (const m of [10, 15, 20]) {
  const lessons = libraryParts("ZuR0yvsMIkc", 0, "Linux", m);
  console.log(
    m,
    lessons.length,
    lessons.every((x) => !x.quiz.length && !x.notes.length),
  );
  assert.equal(lessons.at(-1).end, 16486);
  lessons.forEach((x, i) => {
    assert.equal(x.start, i * m * 60);
    assert(x.end - x.start <= m * 60);
    assert(
      x.quiz.every(
        (q) => q.prompt.includes("_____") && q.options.includes(q.answer),
      ),
    );
  });
  let ls = parts(
    "abcdefghijk",
    0,
    { title: "Test", duration: 14400, chapters: [], cues: [] },
    m,
  );
  assert.equal(ls.length, 240 / m);
}
const sample = transcript(
  "WEBVTT\n\n00:00:15.000 --> 00:00:20.000\nThe earth moves around the sun. Stars generate light.\n\n00:10:05.000 --> 00:11:00.000\nWater dissolves several minerals. Plants require sunlight.",
);
const ls = parts(
  "abcdefghijk",
  0,
  { title: "Science", duration: 1200, cues: sample, chapters: [] },
  10,
);
assert.equal(ls[1].quiz[0].at, 605);
assert.equal(seconds("04:00:00"), 14400);
assert.equal(ls[0].quiz[0].at, 15);
assert.ok(!JSON.stringify(ls[0]).includes("dissolves"));
assert.ok(!JSON.stringify(ls[1]).includes("earth"));
assert.throws(() => transcript("untimed text"));
const edge = parts(
  "abcdefghijk",
  0,
  {
    title: "Test",
    duration: 1500,
    chapters: [],
    cues: transcript(
      "09:59.500 Linux permissions control access to files.\n10:00.000 Pipelines connect multiple commands together.",
    ),
  },
  10,
);
assert.equal(edge[0].notes[0].at, 599);
assert.equal(edge[1].notes[0].at, 600);
assert.equal(edge[2].quiz.length, 0);
assert.equal(edge[2].notes.length, 0);
assert.ok(
  edge[0].quiz.every(
    (q) => q.why.includes(q.answer) || q.why.toLowerCase().includes(q.answer),
  ),
);
