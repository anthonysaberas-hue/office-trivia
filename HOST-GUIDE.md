# Office Trivia: Host Guide

**Play online:** https://anthonysaberas-hue.github.io/office-trivia/
**No internet?** Double-click `index.html` in this folder. It works the same way offline.

## Before the event
1. Open **questions.xlsx** in Excel and read every question. Fix anything you disagree with.
2. Rows whose **Host note** starts with `CHECK:` need a fact check. Fix the row, then delete the `CHECK:` text.
3. Fill in the 9 **Our Office** rows (3 Easy, 3 Medium, 3 Hard). A row with an empty Question is skipped.
   This project's GitHub repository is public. Don't upload a questions.xlsx that contains private office details: keep your filled-in copy on your laptop and load it from there.
4. Save as .xlsx and print the sheet as a backup answer key.
5. Do a 10-minute dry run on the room's projector.

## On the day
1. Connect the laptop to the projector and press **Win+P → Extend**.
2. Open the game: the link above, or double-click **index.html**.
3. Enter the team names (2–4) and drop **questions.xlsx** onto the box. Read any warnings it shows.
4. Click **Open display window**, drag the new window onto the projector, and double-click it to go full screen. If the browser blocks the pop-up, allow pop-ups for this page and click again.
5. Click **Start game**. The projector shows *How to play*. Explain the rules, then click **Show the board**.

## Running a turn
| Moment | What you click |
|---|---|
| Team names a tile | Click the tile on the board in your window |
| Team says "Random" | Click **🎲 Random** under the board. The app picks an open category and level, worth double points. Once per turn. |
| They answer | **Correct** or **Wrong** (you call it when the timer runs out) |
| After a correct answer | **Bank** or **Risk it**, as the team decides |
| Steal | Click the team that buzzed first, then **Correct** or **Wrong**. After a wrong answer, pick the next team that buzzed, or **No steal** |
| Answer shown | **Next team** |

The answer and any notes appear in your window only. The projector shows the answer after the question is resolved.

## Fixing mistakes
- **Undo** steps back through up to 50 clicks.
- **−1 / +1** next to each team adjusts a score by hand, including during a tiebreaker.
- If the browser closes or refreshes, open the game again and click **Resume game**. The projector reconnects by itself within a few seconds; if it doesn't, click **Open display**. Use the same browser and the same link or file as before, because the saved game lives in that browser.
- **End game now** stops immediately, for example when the room booking is up. Any unbanked pot is lost.

## If the projector can only mirror your screen
Click **Hide answers** and judge from the printed sheet.

## Ending
About 10 minutes before the end, click **Last round**. Play continues until every team has had the same number of turns, then the winner and awards appear. A tie for first goes to a buzz-in tiebreaker.

## For whoever maintains this
- Run the tests: `node --test "tests/*.test.js"`. Check the offline version: `node tools/smoke-file.js`.
- `questions.xlsx` is the source of truth for questions. `tools/build-questions.js` only made the first version, and it won't overwrite your edits without `--force`.
