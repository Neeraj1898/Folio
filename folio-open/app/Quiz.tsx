"use client";
import { useState } from "react";
import { clock, type Lesson } from "./study";
export default function QuizPanel({
  lesson,
  replay,
}: {
  lesson: Lesson;
  replay?: (at: number) => void;
}) {
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const questions = lesson.quiz || [];
  const score = questions.filter((q, i) => answers[i] === q.answer).length;
  return (
    <>
      {!!lesson.notes?.length && (
        <section className="keyNotes">
          <h2>Study notes</h2>
          <small>From this part’s transcript</small>
          {lesson.notes.map((cue, i) => (
            <div key={i}>
              {replay ? (
                <button onClick={() => replay(cue.at)}>{clock(cue.at)}</button>
              ) : (
                <b>{clock(cue.at)}</b>
              )}
              <span>{cue.text}</span>
            </div>
          ))}
        </section>
      )}
      {questions.length > 0 && (
        <section className="quiz">
          <div className="row">
            <h2>Quick quiz</h2>
            <b>
              {score} / {questions.length} correct
            </b>
          </div>
          {questions.map((q, i) => (
            <div key={i}>
              <h3>
                {i + 1}. {q.prompt}
              </h3>
              <div className="row">
                {q.options.map((o) => (
                  <button
                    type="button"
                    key={o}
                    disabled={!!answers[i]}
                    className={
                      answers[i]
                        ? o === q.answer
                          ? "right"
                          : answers[i] === o
                            ? "wrong"
                            : ""
                        : ""
                    }
                    onClick={() => setAnswers({ ...answers, [i]: o })}
                  >
                    {o}
                  </button>
                ))}
              </div>
              {answers[i] && (
                <p aria-live="polite">
                  <b>
                    {answers[i] === q.answer
                      ? "Correct. "
                      : "Answer: " + q.answer + ". "}
                  </b>
                  {q.why}
                </p>
              )}
              {answers[i] && answers[i] !== q.answer && replay && (
                <button onClick={() => replay(q.at ?? lesson.start)}>
                  Review {clock(q.at ?? lesson.start)}
                </button>
              )}
            </div>
          ))}
          {Object.keys(answers).length > 0 && (
            <button onClick={() => setAnswers({})}>Retry quiz</button>
          )}
        </section>
      )}
    </>
  );
}
