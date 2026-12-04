# Office Trivia: Push Your Luck (Design Spec)

**Date:** 2026-12-03
**Event:** Team-bonding trivia for the Lebanese ERG, held at the office
**Status:** Draft, awaiting review

---

## 1. Goal

A team trivia game for a 90–120 minute office event. Teams push their luck: they build a pot of points by answering questions in a row and decide when to bank them. A wrong answer loses the pot, and the other teams can steal it.

**Success looks like:** the host runs the whole game from one laptop, the room can follow everything on the projector, all teams stay involved even when it isn't their turn, and scores stay correct even when the host makes a mistake.

## 2. Event constraints

| Item | Value |
|---|---|
| Teams | 2–4, playing in the same room |
| Duration | 90–120 minutes |
| Questions played | About 80–100 (about 60–75 seconds each, including steals) |
| Question bank | 150 (16 categories × 3 levels × 3 questions, plus 6 Surprise questions) |
| Equipment | One laptop running Edge or Chrome, plus a projector or TV (extended display preferred) |
| Internet | Not needed |
| Language | English |

## 3. Game rules

### 3.1 Board
- 16 categories, each with three levels: **Easy = 1 pt, Medium = 2 pts, Hard = 3 pts**.
- Each category–level pair is a **tile** holding 3 questions, which are asked in spreadsheet order.
- A question counts as used once it is shown, whatever the outcome. Questions never repeat.
- A tile greys out when all its questions are used.
- **Surprise tile:** a 17th tile holding 6 questions, all Hard and each worth **5 pts**. They cover random topics and the topic isn't shown until the question is revealed. The questions come up in random order. Otherwise a Surprise question follows every normal rule: it adds to the pot, counts toward the turn cap, and a miss makes a steal worth the pot + 5.
- **Random (added 2026-12-04):** a **🎲 Random** bar beside Surprise. Instead of picking a tile, the active team may roll Random **once per turn**. The app picks a random open tile from the regular categories (never Surprise), and that question is worth **double** its points (Easy 2, Medium 4, Hard 6). Otherwise it follows every normal rule: it adds to the pot, counts toward the turn cap, and a miss makes a steal worth the pot + the doubled value.

### 3.2 Turn order
- The app randomly picks the first team. After that, teams play in a fixed rotation.

### 3.3 A turn
1. The active team picks any tile that isn't greyed out. A turn always starts with at least one question; teams can't pass.
2. The host reads the question and a **30-second** timer starts. The team confers, then the captain gives one answer.
3. **Correct:** the question's points are added to the team's **pot**. The team then chooses:
   - **Bank:** the pot is added to the team's banked score, the pot resets to 0 and the turn ends.
   - **Risk:** the team picks another tile (any category, any level) and the turn continues.
4. **Wrong, or no answer when the timer runs out:** the pot is lost, the steal opens (§3.4) and the turn ends.
5. **Turn cap:** the 5th correct answer in one turn banks the pot automatically and ends the turn.
6. When the timer reaches 0, the app turns it red and beeps. It does **not** mark the answer wrong by itself; the host makes that call.

Banked points can never be lost, except through a manual host correction (§4.5).

### 3.4 Steal
- **Steal value = the lost pot + the value of the missed question.**
  Example: a team with a pot of 6 misses a Hard question, so the steal is worth 6 + 3 = **9**. A miss on the first question of a turn still makes a steal worth that question's value.
- The host announces "Steal for X!" Every team **except the one that missed** can buzz in, by raising a hand, ringing a bell or calling out its name.
- The host selects the first team to buzz, and that team has **5 seconds** to answer.
  - **Correct:** the team adds X straight to its banked score.
  - **Wrong:** no penalty and no gain. The host selects the next team that buzzed, if any.
  - If no team answers correctly, or nobody buzzes, the host picks **No steal** and the points are gone.
- Each team gets at most one steal attempt per question.
- After the steal is resolved, the answer is shown and play passes to the **next team in rotation after the team that missed**. The stealing team does not get an extra turn.

### 3.5 End of game
- When time is nearly up, the host clicks **Last round**. The current turn finishes, and play continues until every team has had the same number of turns. The game then ends.
- If the last unused question is played, the game ends once that question is resolved. If it's answered correctly, the pot banks automatically. If it's missed, the steal (§3.4) is played first.
- Any pot not banked when the game ends is lost. In practice this only happens if the host ends the game mid-turn.
- **Winner:** the highest banked score.
- **Tiebreaker** (only when teams are tied for first place): only the tied teams play. The app draws a random unused Hard question (from a normal category, not Surprise) and the tied teams buzz in. The first correct answer wins. A wrong answer passes the question to the other tied team(s). If nobody gets it right, the app draws another. If no Hard questions are left, the host asks a question of their own and clicks the winner.

### 3.6 Judging
- The host's ruling is final. Close spellings and obvious equivalents count, and the spreadsheet's Host note lists any extra answers to accept.

## 4. The app

### 4.1 Form
- A plain HTML/CSS/JavaScript app with no build step and no install. It opens from a local folder in Edge or Chrome.
- Reading `.xlsx` files uses **SheetJS**, saved into `vendor/` so it works offline.
- Game logic (the rules in §3) lives in its own module, `game.js`, as pure state transitions, kept separate from the screens. That keeps the rules testable without a browser.

### 4.2 Two windows
- **Host window** (laptop screen): the same view as the projector plus the **answer**, the **Host note** and every control.
- **Display window** (projector, full screen with F11): opened by the host with **Open display**. It shows the board, the question, the timer, the pot, the scores and the steal banner. It shows an answer only after the host reveals it.
- The display copies the host's state automatically. If the display window is closed or refreshed, **Open display** brings it back in its current state.
- **Mirrored-screen fallback:** a **Hide answers** switch in the host window hides answers and host notes. The host then judges from a printed copy of the spreadsheet.

### 4.3 Screens

| # | Screen | Shown on projector | Host controls |
|---|---|---|---|
| 1 | **Setup** | Title | Team names (2–4, up to 20 characters each); load `questions.xlsx` by drag-and-drop or file picker; any warnings from checking the file (§5.4); **Start** |
| 2 | **How to play** | A one-screen summary of the rules | **Continue** |
| 3 | **Board** | 4×4 grid of category cards, each with Easy / Medium / Hard buttons and dots for questions left; a top bar with the active team, the pot and every banked score | Click a tile |
| 4 | **Question** | Category, level, points, the question and a 30-second countdown | **Correct**, **Wrong**, pause/resume timer |
| 5 | **Bank or risk** | Updated pot, "Bank or risk?" | **Bank**, **Risk** (back to the board) |
| 6 | **Steal** | "Steal for X!" banner, a 5-second countdown and the team answering | Pick a team (only teams that haven't tried yet), **Correct**, **Wrong**, **No steal** |
| 7 | **Reveal** | The question and its answer | **Next team** |
| 8 | **Tiebreaker** | Tied teams and a Hard question | Pick a team, **Correct**, **Wrong** |
| 9 | **Winner** | Final ranking and awards (§4.6) | **New game** |

Always available to the host: **Last round**, **Undo**, score adjustment (§4.5), **Hide answers** and **Mute**.

### 4.4 Board layout
The board shows categories in spreadsheet order, filling the 4×4 grid row by row. Each category gets one card, and a category with no questions isn't shown. Below the grid, a full-width **★ SURPRISE · 5 pts** bar in a contrasting colour shows dots for the Surprise questions left. Its question screen shows "Surprise!" in place of a category name.

### 4.5 Safety nets
- **Undo:** steps back through the last 50 actions, restoring the whole game state, including which questions are used.
- **Score adjustment:** +1 / −1 on any team's banked score. It can be undone.
- **Autosave:** the full state is saved in the browser after every action. When the page is reloaded, the app offers **Resume game** or **New game**.

### 4.6 Awards (winner screen)
| Award | Goes to | Tie-break |
|---|---|---|
| **Biggest bank** | The team with the largest single bank (a banked pot or a successful steal) | Earliest |
| **Best thief** | The team with the most successful steals | Most points stolen |
| **Boldest crash** | The team with the largest pot lost on a miss (pot only, not the missed question) | Earliest |

An award is hidden if no team qualifies, for example if nobody stole anything.

### 4.7 Look and sound
- Designed for 16:9 and readable from the back of a room. Question text is at least 48 px on the display.
- Each team has a fixed colour that's used everywhere.
- The timer beep is generated in the browser, so there are no audio files. **Mute** turns all sound off.

## 5. Question bank

### 5.1 File
`questions.xlsx`, one sheet, one row per question:

| Column | Required | Notes |
|---|---|---|
| Category | Yes | Exact name; it sets the board order. Use `Surprise` for Surprise questions. |
| Level | Yes | `Easy`, `Medium` or `Hard` (for Surprise rows, always `Hard`; they score 5) |
| Question | Yes | Rows with an empty Question are ignored, which allows blank placeholder rows |
| Answer | Yes | |
| Host note | No | Extra answers to accept, pronunciation, a fun fact to read after the reveal, or `CHECK:` for anything to verify |

### 5.2 Categories (board order)

| | | | |
|---|---|---|---|
| Geography | History | Science & Nature | Space |
| Movies & TV | Music | Sports | Food & Drink |
| Technology | Pop Culture & Internet | Brands & Business | Language & Words |
| **Lebanon** | Animals | Riddles & Logic | **Our Office** |
| ★ **Surprise** (full-width bar under the grid) | | | |

### 5.3 Content
- **Claude drafts** 15 categories × 3 levels × 3 questions = **135 questions**, plus **6 Surprise** questions, for **141** in total. **Our Office** gets 9 blank rows for the organisers to fill in.
- **Surprise questions:** genuinely hard, with each one on a different topic that doesn't overlap the board's categories. Examples: odd world records, etymology, "which came first?", and unusual facts. One of the 6 has a Lebanese angle.
- **Lebanese touch, kept light:** the board is general trivia, not a Lebanese theme.
  - **Lebanon:** all 9 questions.
  - **Food & Drink** and **Music:** 1 of the 3 questions at each level has a Lebanese angle (3 per category).
  - **Geography, History, Movies & TV, Sports, Brands & Business, Language & Words:** 1 question per category has a Lebanese angle, at varying levels.
  - Total: 21 of the 135 drafted questions (about 15%).
- **Difficulty guide:** Easy = most of the room knows it. Medium = about half the room knows it. Hard = about one team in four gets it.
- **Off limits:** politics, religion and sects, the civil war, recent crises and anything divisive. Lebanon history questions stop at Independence (1943).
- **Lasting facts only:** no "current" champions, records, office-holders or recent news, so questions are still right on event day.
- Every answer is checked while drafting. Anything Claude isn't sure of is marked `CHECK:` in the Host note for the organisers to verify.
- Arabic words are written in common Latin spelling (for example *tabbouleh*, *dabke*).

### 5.4 Checks when the file is loaded
The setup screen lists problems without blocking the game:
- Rows missing Category, Level or Answer when a Question is present
- A Level other than Easy, Medium or Hard
- More than 16 categories other than Surprise (only the first 16 are used)
- Surprise rows with a Level other than Hard (treated as Hard)
- Tiles with fewer or more than 3 questions (allowed; the dots show the real count)
- Any Host note containing `CHECK:`

## 6. Deliverables

```
C:\Users\anthony.saber\Downloads\office-trivia\
  index.html            host window (opens the display window)
  display.html          projector window
  game.js               rules and state (no screen code)
  app.js / styles.css   screens and styling
  vendor/xlsx.full.min.js
  questions.xlsx        135 drafted + 6 Surprise + 9 blank "Our Office" rows
  HOST-GUIDE.md         one page: setting up on the day, controls, fallback
  docs/2026-12-03-office-trivia-design.md   this spec
  tests/game.test.js    rule tests (Node built-in test runner)
```

## 7. Testing

- **Rule tests (`game.test.js`):** bank, risk, Surprise scoring 5 and adding to the steal value, the 5-correct auto-bank, a miss followed by a steal (correct, wrong then the next team, no steal), steal value on a first-question miss, turn rotation after a steal, Last round giving equal turns, the board running out, tiebreaker flow, undo across every action type, and award calculation.
- **Browser check:** load the real `questions.xlsx`, play a full short game with 3 teams in both windows, reload mid-turn and resume, test the Hide answers fallback, and check that the display is readable at projector size.
- **Before the event (organisers):** review every question, especially those marked `CHECK:`, fill in Our Office, and do a 10-minute dry run on the room's projector.

## 8. Out of scope

Phone or device buzzers, picture or audio questions, multiple-choice formatting, an in-app question editor, play across multiple rooms, and saved high scores across events.
