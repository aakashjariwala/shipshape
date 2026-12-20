# Grading the review items

About 40 of the 100 points are judgment calls: `reviewTodo` in `check.mjs`'s output. The session that writes the README can't grade them fairly. It knows what it meant to say, and it wants the number to go up. So a separate agent grades them, before and after, from the same brief, without being told which one it's grading or that anything is about to change.

## How

1. Start a fresh agent with the Agent tool (called Task in older versions): one that starts with no memory of this conversation, not a fork of it. Give it the brief below with the three blanks filled in, and nothing else. Leave out the earlier score, what you changed or plan to change, and Shipshape itself.
2. It writes `.shipshape/review.json`. Check that it parses and has every id from `reviewTodo`, then move it to `.shipshape/review-before.json` or `.shipshape/review-after.json` and run `node "$SKILL/scripts/check.mjs" . --review <that file>`.
3. Don't change its grades, and don't send it back to argue for points. If a `why` rests on a fact that's wrong (it says there's no license and there is one), start a new grader with the same brief; if it's wrong again, keep the grade and say so in the report.

The first grader can work while you do step 2 of `SKILL.md`: start it right after the first `check.mjs` run. The second one starts once the README and images are committed, so it reads what a visitor will.

**The fact for `run.works`.** The grader can't run the project, so the brief carries one sentence of what happened, with no opinion in it. Before: "Nobody has tried yet." After: what you saw in step 4, e.g. "The two commands in the README started it on sample data with no other step", or "It also needed `DATABASE_URL`, which the README doesn't list."

**No Agent tool in this session?** Grade the items yourself with the same rules, add `"_gradedBy": "the same session"` to the file, and say in the report that the score was self-graded and will read high.

## The brief

```text
You're grading how a repository presents itself to a stranger who lands on it.

Repo: <absolute path>, as it's checked out now. Change nothing in it except the one file named at the end. Don't read the .shipshape/ folder or the git history: grade the files a visitor sees.

Read the README first, the way a visitor would, and open every image it shows. Then read enough of the repo to check what the README claims: the folders, the main entry points, the manifest, .env.example.

Grade each item below against its guide:
- points: a whole number from 0 to max
- why: the evidence, quoting the README or naming the file
- fix: what would earn the rest (empty at full marks)

Rules:
- Grade what's there, not what it could become and not the effort behind it.
- Don't round up. Graded this way, well-known open-source projects score in the 60s and 70s out of 100. Full marks on an item means you can't name a real improvement.
- A claim you can't find in the code counts against the item it's in.
- You can't run the project. For run.works, this is what happened when someone followed only the README: "<the fact>". Grade from that and the guide.

Items:
<the reviewTodo array from check.mjs, as JSON: id, label, max, guide>

Write <absolute path>/.shipshape/review.json:
{ "<id>": { "points": n, "why": "…", "fix": "…" }, …, "_gradedBy": "a separate agent" }
Then reply with one line per item: id, points/max.
```
