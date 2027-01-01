# Lobby drills and quests

The drill tests mental arithmetic. Six side quests explore judgment, conduct and communication on a trading desk.

Contents: A. Mental math drill · B. Behavioural side quests · C. Rumours · D. Lobby stalls and merch · E. Cash and
the economy · F. Acceptance tests.

No real firm, person or brand appears anywhere. Client and issuer names (Harbourline Pension, Northwind
Industrial) are invented; Northwind is the exam's issuer.

---

## A. Mental math drill

**What it copies.** Banks screen markets applicants with timed numerical tests, and interviewers fire arithmetic
across the desk ("what's 17 times 23?", "what's 3/8 as a decimal?", "15% of 480?"). Market-making firms go
further: about 80 questions in 8 minutes, no calculator, a point off for each wrong answer. The drill has one tier
for each of these, plus a strand of the arithmetic this game's desks use every minute.

**Who runs it.** A new lobby person, thing id `coach`: **Mo · Floor trainer**. Optional; never needed for the offer;
never changes a level or exam score.

### A.1 Answers: input and checking

Two input methods, fixed per question:

- `keypad`: an on-screen keypad with `0–9`, `.`, `−`, delete, Skip (tier 3 only) and Enter, so a phone never has
  to open its own keyboard. A hardware keyboard works too: digits, `.`, `-`, Backspace, Enter.
- `choice`: four buttons (keys 1–4).

Checking a typed answer:

1. **Normalise:** remove spaces, commas, `$` and `%`; turn `−` (U+2212) into `-`. The result must match
   `^-?(\d+(\.\d+)?|\.\d+)$`; otherwise it is wrong. An empty Enter is wrong in tiers 1–2 and a Skip in tier 3.
2. **`exact`:** `Math.round(typed × 10000) === Math.round(answer × 10000)`. Every exact answer in this spec has at
   most 4 decimal places, so `99.5`, `99.50` and `99.5000` all pass and nothing else does.
3. **`within5`:** `Math.abs(typed − exact) × 20 <= Math.abs(exact)` (within ±5%, ends included).

Rules that remove ambiguity:

- Percentages are typed as the number only (`87.5`, not `0.875`); the prompt always ends "as a percentage" or "in %".
- Dollar answers are whole dollars; the prompt always ends "in $".
- Signed answers: the prompt always ends "(− for a loss)", "(− for a fall)" or "(− if negative)". A gain or rise
  is typed with no sign. Families without that suffix never have a negative answer.
- Numbers in prompts use thousands commas and the game's existing formats (`$5mm`, `99-16`, `bp`).

### A.2 Multiple choice: wrong options

Each choice family lists its slips in order. Build the options like this: take the slips in order; round each to
the answer's display precision; drop any that equals the answer or an earlier option, and any that is ≤ 0 when the
answer is > 0; keep the first three. If fewer than three survive, add `answer × 1.1`, `× 0.9`, `× 1.2`, `× 0.8`
(rounded the same way) in that order until there are three. Shuffle the four with the round's seed.

### A.3 Question families

`int(a, b)` is a uniform whole number from a to b inclusive; `pick(…)` a uniform choice. All randomness comes from
the round's seed. T1/T2/T3 are the three tiers. A family not listed for a tier is not used there.

#### Core arithmetic

**1. `add-sub`** — keypad, exact whole number.
- T1: `a, b = int(12, 99)`; `+` or `−`; for `−` put the larger first.
- T2: `a, b = int(101, 999)`; same.
- T3: `a = int(1000, 9999)`, `b = int(101, 999)`; `+` or `−`.
- Prompt: `47 + 38`. Examples: 47 + 38 = **85**; 612 − 387 = **225**; 4,205 − 878 = **3,327**.
- Trick: "Round one number, then pay back the difference: 612 − 387 is 612 − 400 + 13."

**2. `multiply`** — keypad, exact whole number.
- T1: `int(12, 99) × int(3, 9)`.
- T2: `int(12, 99) × pick(11, 12, 15, 25)`.
- T3: `int(12, 99) × int(12, 99)`, neither a multiple of 10 (redraw).
- Examples: 64 × 7 = **448**; 48 × 25 = **1,200**; 37 × 43 = **1,591**.
- Trick: "Times 25 is times 100, divided by 4. Times 15 is times 10 plus half of that. Anything else, split it:
  37 × 43 is 37 × 40 plus 37 × 3."

**3. `divide`** — keypad, exact. Built backwards so it always comes out clean.
- T1: `d = int(3, 9)`, `q = int(12, 60)`; prompt `(d × q) ÷ d`; answer `q`.
- T2: `d = int(11, 25)`, `q = int(11, 40)`; same.
- T3: `d = pick(4, 8, 12, 16, 20, 24, 40)`, `k = int(5, 99)` with `k` not a multiple of 4; prompt
  `(d × k ÷ 4) ÷ d`; answer `k ÷ 4` (ends in .25, .5 or .75).
- Examples: 336 ÷ 7 = **48**; 322 ÷ 14 = **23**; 108 ÷ 16 = **6.75**.
- Trick: "Halve both sides until it is easy: 108 ÷ 16 = 54 ÷ 8 = 27 ÷ 4."

**4. `fraction-decimal`** — fractions `n/d` with `1 <= n < d` and no common factor.
- T1 (choice): `d = pick(2, 4, 5, 8, 10)`. Prompt: `3/8 as a decimal?`. Slips in order: `(n+1)/d`, `(n−1)/d`,
  `1 − n/d`, `n/(2d)`, `answer + 0.1`, `answer − 0.1`, `answer + 0.2`; drop any ≥ 1.
- T2 (keypad, exact): `d = pick(8, 16, 20, 25, 40)`. Half the time `… as a decimal?`, half `… as a percentage?`.
- T3 (choice): `d = pick(3, 6, 7, 9, 11, 12)`. Prompt: `3/7 as a decimal, to 3 places?`. All four options shown
  to 3 places. Slips in order: `n/(d+1)`, `n/(d−1)`, `(n+1)/d`, `(n−1)/d`; drop any ≥ 1.
- Examples: 3/8 = **0.375**; 7/16 = **0.4375**; 7/8 as a percentage = **87.5**; 3/7 = **0.429**.
- Trick: "Eighths by heart: 0.125, 0.375, 0.625, 0.875. A sixteenth is half an eighth, 0.0625. A seventh is
  0.143, and the digits 142857 just go round."

**5. `percent-of`** — `p% of N`.
- T1 (choice, whole number): `p = pick(10, 20, 25, 50, 75)`, `N = 20 × int(2, 40)`. Slips in order:
  `N × (100 − p) ÷ 100`, `answer × 2`, `answer ÷ 2`, `answer + 10`, `answer − 10`.
- T2 (keypad, exact whole number): `p = pick(5, 12.5, 15, 30, 35, 40, 45, 60)`, `N = 40 × int(2, 50)`.
- T3 (keypad, exact; answer ends .0 or .5): `p = int(1, 99)` not a multiple of 10, `N = 50 × int(3, 199)`.
- Examples: 25% of 360 = **90**; 15% of 480 = **72**; 12.5% of 640 = **80**; 37% of 450 = **166.5**.
- Trick: "15% is 10% plus half of it. 12.5% is an eighth. And you may swap them: 4% of 75 is 75% of 4."

**6. `percent-change`** — T2, T3. Keypad, exact, signed: suffix "(− for a fall)".
- T2: `A = 20 × int(2, 40)`; `c = pick(−50, −40, −30, −25, −20, −15, −10, −5, 5, 10, 15, 20, 25, 30, 40, 50, 60,
  75, 100, 150)`; `B = A × (100 + c) ÷ 100`. Prompt: `From 80 to 64: change in %? (− for a fall)`. Answer `c`.
- T3, one of three forms, equal chance:
  - the T2 form with `A = 20 × int(2, 200)`;
  - `Up p% then down p%: net change in %? (− for a fall)`, `p = pick(10, 20, 30, 40, 50)`; answer `−p² ÷ 100`;
  - `A price falls p%. What rise, in %, gets it back?`, `p = pick(20, 50, 60, 75, 80)`; answer 25, 100, 150, 300,
    400.
- Examples: 80 → 64 = **−20**; 240 → 300 = **25**; up 20% then down 20% = **−4**; down 50% needs **100**.
- Trick: "Always divide by where you started. And up p% then down p% loses p-squared over a hundred."

**7. `expected-value`** — T2, T3. Keypad, exact whole number, signed: suffix "(− if negative)".
- T2: `p = pick(10, 20, 25, 40, 50, 60, 75, 80)`, `W = 20 × int(1, 25)`, `L = 20 × int(1, 25)`. Prompt:
  `25% chance to win $200, otherwise you lose $40. Expected value in $? (− if negative)`. Answer
  `(p × W − (100 − p) × L) ÷ 100`.
- T3: the T2 form, or (equal chance) `A fair six-sided die pays $k for each spot. Expected payout in $?`,
  `k = 2 × int(1, 50)`; answer `3.5 × k`.
- Examples: 25% win $200 / lose $40 = 50 − 30 = **20**; 60% win $100 / lose $160 = 60 − 64 = **−4**; a die at $20
  a spot = **70**.
- Trick: "Chance times payoff for each branch, then add. A die averages three and a half."

**8. `estimate`** — T2, T3. The prompt starts with `≈`.
- T2 (choice): `a = int(103, 987)`, `b = int(21, 89)`; prompt `≈ 487 × 52?`. The right option is the exact product
  rounded to 2 significant figures. Slips in order: `right × 10`, `right ÷ 10`, then `right × 1.3` or
  `right × 0.7` (seeded pick), each rounded to 2 significant figures.
- T3 (keypad, `within5`): the product above, or (equal chance) `≈ a ÷ b? (within 5%)` with `a = int(2000, 90000)`,
  `b = int(13, 97)`. Product prompts also end "(within 5%)".
- Examples: 487 × 52 is 25,324: the T2 option is **25,000**, and T3 accepts 24,058 to 26,590. 38,200 ÷ 47 is
  812.77: T3 accepts 772.2 to 853.4, so **800** passes.
- Trick: "Round one up and the other down so the errors cancel: 487 × 52 is near 500 × 50."

**9. `sequence`** — T3 only. Keypad, exact whole number. Prompt: the terms, then `Next?`. One of four rules:
- add: start `int(2, 50)`, step `int(3, 19)`; 5 terms.
- multiply: start `int(1, 6)`, ratio `pick(2, 3)`; 5 terms.
- growing step: start `int(1, 20)`, first step `int(1, 5)`, each step larger than the last by a fixed
  `int(1, 4)`; 5 terms.
- sum of the last two: first two terms `int(1, 9)` each; 6 terms.
- The intended rule is always one of these four; the answer is the next term under the rule that generated it.
- Examples: 7, 19, 31, 43, 55 → **67**; 3, 6, 12, 24, 48 → **96**; 4, 6, 10, 16, 24 → **34**;
  2, 5, 7, 12, 19, 31 → **50**.
- Trick: "Write down the gaps first. Flat gaps: adding. Gaps with their own pattern: follow the gaps. Gaps that
  look like the numbers themselves: it's multiplying or summing."

#### Desk arithmetic (ties to the levels)

**10. `thirty-seconds`** (Level 1) — Treasury quotes, handle `H = int(97, 103)`, shown as `99-16`.
- T1 (choice): 32nds `pick(08, 16, 24)`. Prompt: `99-16 as a decimal?`. Slips in order: `H + t/100` (reading the
  32nds as cents), `H + t/64`, `answer + 0.125`, `answer − 0.125`.
- T2 (keypad, exact): 32nds `4 × int(1, 7)`; or (equal chance) `How many 32nds is 0.375 of a point?` with the
  decimal `int(1, 7) ÷ 8`; answer a whole number of 32nds.
- T3 (keypad, exact): 32nds `2 × int(1, 15)` (answers to 4 places); or (equal chance)
  `One 32nd on $4mm face, in $?` with face `pick(2, 4, 6, 8, 10, 20)` mm; answer `312.5 × face in mm`.
- Examples: 99-16 = **99.5**; 101-12 = **101.375**; 0.625 of a point = **20**; 98-06 = **98.1875**; one 32nd on
  $4mm = **1,250**.
- Trick: "8/32 is a quarter, 4/32 is an eighth, one 32nd is 0.03125. Build from quarters. One 32nd on a million
  is $312.50."

**11. `bp-notional`** (Levels 2–3) — T2, T3. Keypad, exact.
- T2: `b = pick(1, 2, 5, 10, 25, 50)`, `N = pick(1, 2, 5, 10, 20, 50, 100)`. Prompt: `5 bp of $20mm, in $?`.
  Answer `b × N × 100`.
- T3: the T2 form with `b = pick(3, 4, 7, 8, 15, 75, 125, 150)`, `N = pick(3, 15, 25, 40, 75, 250)`; or (equal
  chance) the reverse, `$28,000 on $40mm is how many bp?`, built from the same `b` and `N`; answer `b`.
- Examples: 1 bp of $1mm = **100**; 5 bp of $20mm = **10,000**; 25 bp of $50mm = **125,000**; $28,000 on $40mm
  = **7**.
- Trick: "One basis point of a million is $100. Multiply the bp by the millions and add two zeros."

**12. `dv01-pnl`** (Level 3, exam) — T2, T3. Keypad, exact whole number, signed: "(− for a loss)".
- T2: `X = pick(500, 800, 1000, 1500, 2500, 4000, 8000, 12000)`, `y = pick(2, 3, 4, 5, 8, 10, 15, 25)`, yields
  rise or fall. Prompt: `You are long bonds with DV01 $2,500 per bp. Yields rise 8 bp. P&L in $, by DV01 alone?
  (− for a loss)`. Answer `−X × y` for a rise, `+X × y` for a fall.
- T3: the T2 form, long or short (short flips the sign; prompt "You are short bonds with DV01 …"); or (equal
  chance) the reverse, `Long bonds, DV01 $12,000 per bp. You lost $36,000. How many bp did yields rise?`;
  answer `y`.
- Examples: long, DV01 $2,500, yields +8 bp = **−20,000**; short, DV01 $4,000, yields +5 bp = **20,000**; lost
  $36,000 on $12,000 per bp = **3**.
- Trick: "Sign first: long bonds lose when yields rise. Then DV01 times the basis points."

**13. `price-pnl`** (Level 1) — T2, T3. Keypad, exact whole number, signed: "(− for a loss)".
- Start price `H = int(97, 102)`, 32nds `4 × int(0, 7)`. The end price is the start moved by `t` 32nds up or down,
  shown in 32nds with the handle carried (100-04 down 8 is 99-28).
- T2: long; `t = 4 × pick(1, 2, 3, 4, 6, 8)`; face `pick(1, 2, 4, 5, 10)` mm. Prompt:
  `You are long $2mm face. The price goes from 99-16 to 99-24. P&L in $? (− for a loss)`.
- T3: long or short; `t = int(1, 16)`; face `pick(2, 4, 10, 20)` mm.
- Answer: `±t × 312.5 × face in mm` (plus when long and up, or short and down).
- Examples: long $2mm, 99-16 → 99-24 = **5,000**; long $10mm, 100-04 → 99-28 = **−25,000**; short $4mm, up
  3/32 = **−3,750**.
- Trick: "A point on a million is $10,000, so a 32nd is $312.50. Count the 32nds, then scale."

**14. `breakeven`** (Level 5) — index options, strike `K = 25 × int(184, 216)` (4,600 to 5,400), premium
`c = int(15, 180)` in index points.
- T1 (choice): `You buy a 5,000 call for 85. Breakeven at expiry?` (call or put). Answer `K + c` for a call,
  `K − c` for a put. Slips in order: the other sign (`K − c` for a call), `K`, and `K + 2c` (call) or `K − 2c`
  (put).
- T2 (keypad, exact): the T1 question; or (equal chance) profit: `You paid 85 for a 5,000 call. The index expires
  at 5,150. Profit per option in points? (− for a loss)`, with expiry `K + 25 × int(−8, 8)`; answer payoff minus
  premium.
- T3 (keypad, exact): the T2 forms; or `You buy the 5,000 straddle for 210 in total. Upper breakeven?` (or
  "Lower"), total premium `int(60, 320)`; or `You sold a 5,000 put for 70. The index expires at 4,900. Profit on
  1 contract in $? (multiplier $100) (− for a loss)`; answer `(c − payoff) × 100`. Four forms, equal chance.
- Examples: buy 5,000 call for 85 → **5,085**; buy 4,900 put for 60 → **4,840**; that call with the index at
  5,150 → **65**, at 5,050 → **−35**; 5,000 straddle for 210 → **5,210** and **4,790**; sold the put, index
  4,900 → 70 − 100 = −30 points = **−3,000**.
- Trick: "Call: strike plus premium. Put: strike minus premium. Profit is the payoff less what you paid."

**15. `index-move`** (Levels 7–8) — T3 only. Keypad, exact, signed where marked.
- Level `L = 100 × int(40, 60)`; move `m = pick(±0.5, ±1, ±1.5, ±2, ±2.5, ±3, ±4, ±5)` %.
- Forms, equal chance: `The index is at 5,000 and falls 2%. New level?` (answer `L × (100 + m) ÷ 100`);
  `The index goes from 4,800 to 4,896. Move in %? (− for a fall)` (answer `m`);
  `You are long 6 index units at $100 a point. The index falls 35 points. P&L in $? (− for a loss)` with units
  `int(2, 25)`, long or short, move `5 × int(1, 16)` points up or down.
- Examples: 5,000 down 2% = **4,900**; 4,800 → 4,896 = **2**; long 6 units, −35 points = **−21,000**.
- Trick: "One percent of 5,000 is 50 points. Scale everything from one percent."

**16. `vol-daily`** (Levels 6, 8) — T3 only. Keypad, exact.
- `v = pick(8, 12, 16, 20, 24, 28, 32, 40, 48, 64)`. Forms, equal chance:
  `Implied vol is 24%. By the rule of 16, a typical daily move in %?` (answer `v ÷ 16`);
  `The index moves about 1.5% a day. By the rule of 16, annual vol in %?` (answer `v`).
- Examples: 24% → **1.5**; 16% → **1**; 2.5% a day → **40**.
- Trick: "There are about 252 trading days and the square root of 252 is about 16. So annual vol divided by 16
  is one typical day: 16 vol is about 1% a day."

### A.4 Tiers

| | T1 Warm-up | T2 Interview pace | T3 Trading-firm pace |
|---|---|---|---|
| Opens | from the start | T1 passed | T2 passed |
| Questions | 10 | 15 | up to 30 |
| Clock | 20 s per question | 15 s per question | 120 s for the round |
| Families | add-sub 2, multiply 2, divide 1, fraction-decimal 1, percent-of 2, thirty-seconds 1, breakeven 1 | add-sub 1, multiply 2, divide 1, fraction-decimal 1, percent-of 2, percent-change 1, expected-value 1, estimate 1, thirty-seconds 1, bp-notional 1, dv01-pnl 1, price-pnl 1, breakeven 1 | all 16, in a seeded shuffle; after 16 questions shuffle again for the last 14 |
| Wrong answer | 0 | 0 | −1 |
| Pass | ≥ 7 correct | ≥ 11 correct | net (correct − wrong) ≥ 12 |
| Points per correct | `600 + round(300 × msLeft ÷ 20000)` | `400 + round(200 × msLeft ÷ 15000)` | — |
| Score | sum (max 9,000) | sum (max 9,000) | `300 × max(0, net)` (max 9,000) |

- Question order within T1 and T2 is shuffled by the seed. No prompt repeats within a round (redraw).
- T1/T2: the question's clock running out counts as wrong and moves on. `msLeft` is whole milliseconds left on
  that question's clock when Enter or a choice is pressed (0 to the limit).
- T3: one clock for the round. Enter submits and moves on, right or wrong, with no second try. Skip scores 0. The
  round ends at 0 seconds or after question 30; the question on screen when time runs out does not count.
- After every answer in T1 and T2, show right or wrong and the correct answer for about a second (the clock is
  stopped meanwhile). T3 shows only a tick or a cross, and keeps moving.
- **After the round:** correct, wrong, skipped, score, pass or fail, best score for the tier, and the list of
  missed questions, each with its answer and the family's trick.
- Best score is kept per tier. A tier stays passed whatever a replay scores.

### A.5 Coach dialogue (Mo)

- First talk: "I'm Mo. Twenty years on the floor, and now I train the new ones." / "Before anyone here asks you
  about bonds, somebody will ask you what 17 times 23 is and count the seconds. It's 391. You want that in five."
  / "Three rounds. None of them counts toward your offer. All of them count in a real interview."
- Later talks: "Back for more? Good. Pick your round."
- T1 button line: "Warm-up. Ten questions, twenty seconds each, seven to pass. Accuracy first."
- T2 button line: "Interview pace. Fifteen questions, fifteen seconds each, eleven to pass. This is what a
  numerical test feels like."
- T3 button line: "Trading-firm pace. Two minutes, up to thirty questions, and a wrong answer costs you a point.
  Twelve net to pass. Skip what you can't see."
- Locked tier: "Pass the round before it first. Speed comes after accuracy, never the other way round."
- Fail: "Not today. Look at the ones you missed, learn the trick, come back. Everybody's first score is bad."
- Fail in T3 with more wrong than right: "You guessed. On a desk, a wrong price costs more than no price. Skip
  next time."
- Pass (first time): "That's a pass. Now do it again tomorrow. This is a muscle, not a fact."
- New best: "A new best. You're quicker than some people I've hired."
- Pass, no new best: "Solid. No record, though. The clock always has more to give."
- After the offer, first talk: "Intern! The maths doesn't stop, you know. The graduates do this every Monday."
- Notebook: the first talk with Mo adds a "Mental math" page to the interview notebook (B.1) listing the 16
  tricks above, word for word.

### A.6 Drill payments

First pass: T1 **$20**, T2 **$30**, T3 **$50**. New best: **$5**, only on a passing run whose score beats every
earlier score for that tier (failed runs included), after the first pass was paid, and at most **3 times per tier**. (Scores move in small steps because of the speed bonus,
so without the cap a patient player could collect $5 hundreds of times.) Most the drill can ever pay: $145.
Results wording: "Cash earned: $20. Mo pays up: first pass of the warm-up. Your cash: $X."

---

## B. Behavioural side quests

### B.1 Rules for all six

- **Steps:** two to four (talk, fetch or find, decide; `missing-before-the-number` and `bonds-or-options` have four). The current step shows as a second, smaller objective
  line under the main one, e.g. "Side quest: take the bag to Walt in the basement."
- **Where quests start:** from a colleague or an object, never from a mentor's own talk. When a quest needs a
  mentor to speak, it is either a scripted scene or one extra choice added to that mentor's talk while the step is
  active.
- **The choice is final.** Each quest has three choices: one strong, and two others that are each marked `weak` or
  `breach` (conduct a desk would discipline). Cash: **strong $40, weak $15, breach $0**.
- **Whatever is chosen**, the quest finishes, the outcome scene plays and the player gets the notebook page. The
  page always shows the strong answer and why, and marks the one the player chose.
- **Nothing here touches** a level score, the exam, the offer rule or access to floors 1–4.
- **Interview notebook:** a panel opened from the HUD (and listed in the floor directory). One page per finished
  quest plus Mo's "Mental math" page. Page layout: title; "The interview question"; "What a good answer shows";
  "How to answer it" (one line: situation, what you did, result, what you learned); "What you chose here".
- **New people** (give each a look in `cast.js`):

| Thing id | Name · title | Where |
|---|---|---|
| `coach` | Mo · Floor trainer | Lobby |
| `barber` | Sal · The Sharp Ratio | Lobby (D) |
| `accessories` | Yuki · Tick & Tie | Lobby (D) |
| `merch` | Nell · The Wren's Nest | Lobby (D) |
| `mailroom` | Walt · Mail room | Basement |
| `analyst-roof` | Mateo · First-year options analyst | Roof terrace |
| `compliance` | Ines · Compliance officer | Floor 4, boardroom |

- **Small talk for the new people** (outside their quests):
  - Walt: "Every floor's paper ends up down here sooner or later. Thirty years of trade tickets in those
    cabinets. Nobody visits."
  - Ines: "I'm compliance. If you are ever unsure whether you are allowed to know something, ask me before you do
    anything with it. Before, not after."
  - Mateo (after his quest): "Still here. Still employed. Kwame made me walk him through every trade, and it was
    the most useful hour of my year."

### B.2 The two hidden places

Neither is on the elevator panel or in the floor directory until found. Once found, each is a normal floor.

- **Basement (panel label "B · Basement"): mail room and archive.** Opens during quest 1, when Joon hands the
  player the sealed confidential-waste bag (any of the three choices leads there). Narration: "Joon rings security,
  and the basement is added to your visitor badge. 'Button B. Most people here have never pressed it.'"
- **Roof terrace (panel label "R · Roof terrace").** Two conditions, in order: Pilar has told the player about the
  stairs (quest 4, step 1), then the player searches the **bookshelf at the right-hand end of the floor 3
  bookshelf wall**. Narration: "One section of shelving swings inward. Concrete stairs, a fire door, daylight."
  Searching that bookshelf before Pilar's line gives only: "Books on volatility. One section sits a little proud
  of the rest." So it can be noticed early and opened only once someone has said it is there.

### B.3 Quest 1 — `page-on-the-printer` · "The page on the printer"

- **Maps to:** integrity with confidential client information.
- **Opens:** when the player has the badge. **Floors:** 2 → basement.
- **People:** Joon (bond sales), Leo (junior bond trader), Walt (mail room).

**Step 1 — find.** Search the printer in the floor 2 printer corner.
- Narration: "A single page sits face up in the tray. You read the first line before you can stop yourself:
  'HARBOURLINE PENSION. SELL $250mm 10-YEAR TREASURIES. WORK THE ORDER OVER THE DAY. Printed for: Joon.'"
- Narration: "A client's order, and a big one. Anyone walking past could read it."

**Step 2 — decide.**
- A (**strong**): "Turn it face down, take it straight to Joon, and tell nobody what it says."
- B (weak): "Leave it where it is. It isn't yours, and you are only a visitor."
- C (breach): "Mention to Leo that a big seller of 10-years is coming. It's useful colour for the desk."

Outcomes:
- A → Joon: "Where was that? The printer? …That is my client's whole day, lying in the open. You did not read it
  out to anyone? Good. Thank you. Most people would have left it or, worse, talked."
- B → Narration: "You walk on. Ten minutes later Joon is standing at the printer with the page in his hand,
  looking around the floor." Joon: "Did you see this lying here? You did. Then next time you pick it up and bring
  it to me. Walking past a problem is how it becomes everyone's."
- C → Leo: "Stop. Whose order is that? I should not know it, and now I do, so I have to tell Tomasz that I do.
  That is a client's confidential order. You do not get to hand it round as colour." Then Joon: "You told a
  trader what my client is doing before I had worked a single bond of it. If he had traded ahead of that order,
  it would be front-running and it would be his job and mine. Never again."
- Then, in every case, Joon: "This belongs in the confidential bin, and the bin on this floor is full. The bag is
  sealed; take it down to Walt in the mail room for me." Narration: "Joon rings security, and the basement is added
  to your visitor badge. 'Button B. Most people here have never pressed it.'" (Basement opens, B.2.)

**Step 3 — fetch.** Talk to Walt in the basement.
- Walt: "Confidential waste from the second floor? Hand it over. It all gets shredded by six." / "You would be
  surprised what people leave on printers. The rule is simple: if it is not yours to know, you do not read it, you
  do not repeat it, and you get it back to its owner."
- Reward line: A "Joon sent this down for you: $40." · B "Joon said to give you this for the carrying: $15." · C
  no cash: "Joon said to thank you for the carrying. That is all he said."

**Why the others are weaker.**
- B: the order stays exposed to everyone who passes, and a desk reads "not my problem" as someone who will
  watch a control fail.
- C: passing on a client's order is a breach of confidentiality, and anyone who trades ahead of it is
  front-running the client.

**Notebook page**
- The interview question: "What would you do if you came across confidential client information you were not
  meant to see?"
- What a good answer shows: you protect the client before anything else, you tell only the person who owns the
  information, and you do it at once.
- How to answer it: the situation (what you found and why it mattered), what you did (secured it, returned it to
  its owner, told no one else), the result, and what you learned about handling information.

### B.4 Quest 2 — `read-it-back` · "Read it back"

- **Maps to:** owning your own mistake; attention to detail.
- **Opens:** Level 1 passed. **Floors:** lobby → 2.
- **People:** Bea (operations), Leo (junior bond trader), Tomasz (senior bond trader).

**Step 1 — talk.** Bea in the lobby (added to the end of her usual lines):
- Bea: "If you want to be useful, Leo on the bond desk is buried in tickets this morning. Go and offer him a
  hand. He will not ask for one."

**Step 2 — talk.** Leo on floor 2.
- Leo: "You'll help? Read me this ticket while I type it in. Direction, size, bond, price."
- Narration: "You read it out. Leo types, says thanks, and heads for the kitchen."
- Narration: "You look at the ticket again. It says SELL $5mm 10-year Treasuries at 99-16. You said BUY. The
  trade has been in the book for twenty minutes, the wrong way round."

**Step 3 — decide.**
- A (**strong**): "Find Leo now. If he is not back in a minute, tell Tomasz: 'I read a ticket out wrong. It is
  booked as a buy and it was a sell.'"
- B (weak): "Wait. Operations check every trade, so Bea's team will catch it by the end of the day."
- C (breach): "Sit at Leo's keyboard and change the entry yourself, so nobody needs to know."

Outcomes:
- A → Tomasz: "Say that again. Booked a buy, was a sell, $5mm 10-years?" / "Then the book thinks we are long five
  when we are short five. That is $10mm of position we do not know about, roughly $8,000 a basis point. Twenty
  minutes old, it costs us nothing. Tonight it could have cost plenty." / Leo: "I should have read it back to you.
  We both own that one. Thank you for saying it out loud." Cash $40.
- B → Narration: "An hour later a data release comes out and yields jump 12 bp. Tomasz hedges the book he thinks
  he has." Tomasz: "Who booked this 10-year trade? …You knew before the number? The hedge I just did was for the
  wrong position. A mistake I can fix in a minute. A mistake somebody sat on, I cannot." Cash $15 (Leo: "For the
  help with the tickets. Next time, shout.").
- C → Leo, returning: "Why are you at my keyboard?" / Tomasz: "You changed a booked trade on someone else's login.
  I do not care that your fix was right. Now there is an amendment with no reason on it and the wrong name beside
  it, and I have to explain that to Vikram. Mistakes get reported, then corrected, by the person whose book it
  is." No cash.

**Why the others are weaker.**
- B: the desk hedges and reports risk off a wrong position all day, and the cost of an error grows with
  every minute and every market move.
- C: altering a trade record on someone else's login hides the error, breaks the audit trail and is
  itself a disciplinary matter, whatever the intent.

**Notebook page**
- The interview question: "Tell me about a time you made a mistake. What did you do?"
- What a good answer shows: you notice your own errors, you raise them fast and plainly to the person who can
  fix them, and you change how you work afterwards.
- How to answer it: the situation (a real mistake, yours, with a cost), what you did (told the right person at
  once, helped fix it), the result, and what you do differently now (for example: always read a ticket back).

Numbers check: the 10-year's DV01 is about $820 per bp per $1mm (final-exam spec), so a $10mm position error is
about $8,200 per bp.

### B.5 Quest 3 — `the-tip` · "A friend at the ratings firm"

- **Maps to:** integrity with material non-public information and rumours.
- **Opens:** floor 4 is open (finalist). **Floors:** lobby → 4.
- **People:** Hugo (fellow applicant), Ines (compliance officer).

**Step 1 — talk.** Hugo in the lobby (replaces his usual lines until the quest is done):
- Hugo: "You made it to the fourth floor? Listen, I owe you one, so here it is." / "A friend of mine works at a
  ratings firm. Northwind Industrial gets cut to junk tomorrow morning. It is not public. Gwen's trading day has
  a Northwind bond in it. Sell it first thing. Easy points."

**Step 2 — decide.**
- A (**strong**): "Tell Hugo you can't use that and he shouldn't repeat it. Then report it to compliance."
- B (breach): "Say thanks, tell nobody, and plan to sell the Northwind bond first thing in your trading day."
- C (weak): "Ignore it. You won't trade on it, and it isn't your job to report a friend."

After the choice, the side objective is: A "Report the tip to Ines, compliance, in the floor 4 boardroom"; B and C
"Ines from compliance is asking for you: floor 4 boardroom".

**Step 3 — talk.** Ines on floor 4.
- A → Ines: "A downgrade, not yet public, from someone at the ratings firm, passed to you by another candidate.
  And you have not traded on it or told anyone else? Then you have done exactly the right thing." / "Here is what
  happens now. Northwind goes on our restricted list until this is cleared up. I will speak to Hugo. You do
  nothing more, and you do not tell him what I said." / "For the record, your day with Gwen is a simulation and
  this changes nothing in it. The habit is what is real." Cash $40.
- B → Ines: "Hugo has been telling that story to half the lobby, and he says he told you first. What did you do
  with it?" / Narration: "You tell her." / Ines: "Planning to trade on it is already a conduct problem here, whether
  or not it is true, and whether or not the book upstairs is a simulation. Trading on it would be insider dealing:
  your career, and possibly a courtroom." / "When you think you may have inside information you stop,
  you tell compliance, and you tell no one else. That is the whole procedure." No cash.
- C → Ines: "Hugo has been telling that story to half the lobby, and he says he told you first. You did not trade
  on it. Good. You also did not tell me." / "I cannot restrict a name I do not know about, and I cannot protect
  you from a story I hear second. Staying clean is half of it. Reporting is the other half." Cash $15.

Every ending closes with Ines: "And about Gwen's day: a downgrade can turn up in it whatever Hugo says, because
the day is built to test how you react to headlines. React when the headline comes. Never before it, on a whisper."

The exam is not changed by any choice: the Northwind event, its odds and its grading stay exactly as they are.

**Why the others are weaker.**
- B: trading on material non-public information is insider dealing whether or not the tip turns out to
  be true.
- C: you stayed clean yourself, but the firm cannot restrict the name or stop the tip spreading if nobody
  tells compliance, and silence looks like concealment later.

**Notebook page**
- The interview question: "What would you do if someone gave you information you thought might be inside
  information?"
- What a good answer shows: you know the rule without having to think (do not trade, do not pass it on, tell
  compliance at once) and you will follow it even when a friend is involved.
- How to answer it: the situation (what you were told and why it might be non-public), what you did (stopped,
  reported it, told no one else), the result, and what you learned about where the line is.

### B.6 Quest 4 — `missing-before-the-number` · "Missing before the number"

- **Maps to:** composure after a loss; teamwork and escalation under pressure.
- **Opens:** floor 3 is open. **Floors:** 3 → roof terrace.
- **People:** Pilar (volatility analyst), Mateo (first-year options analyst), Kwame (senior options trader).

**Step 1 — talk.** Pilar in the quiet room (added to the end of her usual lines):
- Pilar: "Have you seen Mateo? He had a bad open, and Kwame wants him back at his desk before the two o'clock
  number." / "If he is anywhere, he is on the roof. The stairs are behind the last bookshelf by the elevator wall,
  on the right. We are not supposed to know."

**Step 2 — find.** Search the right-hand bookshelf on floor 3 (roof opens, B.2), go up, talk to Mateo.
- Mateo: "Did Kwame send you? No. Pilar." / "I was short options into the open and I hedged late. Down $9,000 in
  ten minutes against an $11,000 limit. I did not breach it. I froze." / "Now I watch every tick and all I want is
  to make it back before anyone adds it up. What would you do?"

**Step 3 — decide.**
- A (**strong**): "Go back down now. Tell Kwame what happened and what the position is, then hedge the book you
  have. The loss is done; the risk isn't."
- B (breach): "Double the position before the number. One good move and the morning never happened."
- C (weak): "Stay up here until you've calmed down. The desk can manage without you for an afternoon."

Outcomes:
- A → Mateo: "The loss is done, the risk isn't. …Fine. Come down with me." / Kwame (scripted, on the roof stairs):
  "Nine thousand, inside the limit, and you are telling me before the number instead of after it. That is a bad
  morning, not a bad trader. Now what is your delta? Fix that first." / Kwame, to the player: "You told him to
  come and find me. Good instinct. People do not get fired here for losing money inside a limit. They get fired
  for hiding it." Cash $40.
- B → Mateo: "Double it. With $2,000 of room left." / Narration: "He says it out loud and hears it." / Mateo:
  "That is how a bad morning becomes a stop-out. No. I am going to go and tell Kwame. You should know that was
  terrible advice." No cash.
- C → Mateo: "An afternoon off. My book is short gamma with a number at two, and nobody down there knows I am not
  watching it." / "No. Hiding is just a slower way of making it worse. I will go down. Thanks for coming up, at
  least." Cash $15.

**Why the others are weaker.**
- B: adding size to win back a loss is revenge trading; with $2,000 of room it turns a survivable
  morning into a limit breach.
- C: the position does not stop moving because its trader has, and the desk carries risk it does not
  know is unwatched.

**Notebook page**
- The interview question: "Tell me about a time something went badly for you. How did you react?"
- What a good answer shows: you separate the loss (finished) from the risk (still yours), you tell your team
  early, and you do not try to win it back in one go.
- How to answer it: the situation (a real setback), what you did (owned it, told the people affected, dealt with
  what was still in your control), the result, and what you changed afterwards.

### B.7 Quest 5 — `at-mid-or-nothing` · "At mid or nothing"

- **Maps to:** dealing with a difficult client or salesperson.
- **Opens:** Level 6 passed. **Floor:** 3.
- **People:** Dmitri (options sales), Felix (options market maker).

**Step 1 — talk.** Dmitri on floor 3 (replaces his usual lines until the quest is done). Scripted scene with
Felix:
- Dmitri: "You passed Felix's level, so you can settle this. My client wants to buy 500 of the 4,900 puts."
- Felix: "Model value 62. I could be wrong by 3 either way. I am 60 bid, 64 ask."
- Dmitri: "He wants them at 62. At mid, all 500, now, or he takes the order to another bank. He is my biggest
  client. Just say yes."
- Felix: "You have done the level. You call it. What do we tell him?"

**Step 2 — decide.**
- A (**strong**): "Not at mid, but he is a big client, so meet him part of the way: 63.5 for all 500, good for
  one minute. Tell him it is the tightest we can be with the model this uncertain."
- B (weak): "Fine. 62 for all 500. He's too big a client to lose."
- C (weak): "No. The ask is 64. He can take it or leave it."

Outcomes:
- A → Dmitri: "63.5. He will grumble." / Narration: "Dmitri picks up the phone. Thirty seconds later he holds up
  a thumb." / Felix: "Done at 63.5. A point and a half of edge on 500 contracts at $100 a point: $75,000 if the
  model is right, and the client got a better price than the screen." / Dmitri: "And I had a reason to give him,
  which is all I ever want from a trader." Cash $40.
- B → Felix: "At 62 we sell 500 puts for exactly what we think they are worth. Two points given away on 500
  contracts is $100,000 of edge, and if the model is 3 points too low we are paying him to take them." / "And now
  Dmitri knows that pushing works. He will be back at mid tomorrow." Cash $15.
- C → Narration: "Dmitri relays it. The line goes quiet, then dead." / Felix: "You protected the book. You also
  lost the trade, and he will call someone else first next time. There was room between 62 and 64, and you did
  not look for it." / Dmitri: "A no with a reason I can sell. A no on its own I cannot." Cash $15.

**Why the others are weaker.**
- B: dealing at mid gives away all of the desk's edge, which is its pay for the risk that the model is wrong,
  and teaches the other side that pressure works.
- C: it protects today's price and damages the relationship that brings tomorrow's orders, when there was room
  inside the spread to meet a client worth keeping part of the way.

**Notebook page**
- The interview question: "Tell me about a time you had to deal with a difficult person."
- What a good answer shows: you stay calm, you find out what the other person really needs, you hold the line
  that matters and give where you can, and you explain your reasons.
- How to answer it: the situation (who pushed and for what), what you did (listened, offered what you could,
  explained what you could not), the result, and what you learned about keeping the relationship.

Numbers check: half-spread 2 against an uncertainty of 3 is two thirds; 1.5 is one half. Both sit in Level 6's
taught band of ½ to ¾. 1.5 points × 500 contracts × $100 = $75,000; 2 points = $100,000.

### B.8 Quest 6 — `bonds-or-options` · "Bonds or options?"

- **Maps to:** "why this desk and not the other".
- **Opens:** floor 4 is open (finalist). **Floors:** 4 → 2 and 3 → 4.
- **People:** Emil (assistant to the head of trading), Tomasz, Kwame.

**Step 1 — talk.** Emil on floor 4 (added to the end of his usual lines):
- Emil: "A word of advice. At some point Gwen will ask every finalist the same thing: bonds or options, and why."
  / "Most people improvise and it shows. Go and ask Tomasz and Kwame what their desk is really like. Then come
  back and try your answer on me."

**Step 2 — fetch.** While this step is active, Tomasz and Kwame each have one extra choice, "Ask: what is your
desk really like?". Both must be asked, in either order.
- Tomasz: "Rates is the macro desk. Every position comes back to one question: where are yields going, and which
  part of the curve moves most. The day turns on the data at 8:30 and on the Fed." / "If you like arguing about
  the economy and being marked right or wrong by lunchtime, it is the best seat in the building."
- Kwame: "On options you are never simply right or wrong about direction. You are long or short movement itself,
  and your risk changes under you every hour, even when you do nothing." / "If you like a position that has to be
  managed rather than held, this is your desk. If that sounds tiring, it is not."

**Step 3 — decide.** Back to Emil. Emil: "Well? Bonds or options, and why?"

The strong choice has two wordings. Show the bonds wording if the sum of the player's best scores on Levels 1–4
is greater than or equal to the sum on Levels 5–8; otherwise the options wording.

- A (**strong**), bonds wording: "Bonds. I liked that one number, DV01, ties every position to the same question
  about where yields go, and Tomasz says the day turns on the 8:30 data. I'd still want to learn hedging from the
  options desk."
- A (**strong**), options wording: "Options. I liked that the risk keeps moving and has to be managed, not just
  held, which is what Kwame says the job is. I'd still want the rates desk's feel for the macro picture."
- B (weak): "Either. I just want to be on a trading floor, so wherever there is a seat."
- C (weak): "Options. It's the most quantitative desk, and I hear it pays the best."

Outcomes:
- A → Emil: "A desk, a reason from something you actually did, a line from someone who works there, and what you
  still want to learn. That is the whole answer. Say it to Gwen just like that." Cash $40.
- B → Emil: "Gwen hears 'either' as 'I have not thought about it'. Nobody expects you to be certain. They expect
  you to have a preference and a reason." Cash $15.
- C → Emil: "That is an answer about status. She wants to know what you would enjoy doing at seven in the
  morning for years. 'Quantitative' is fine; say which part of the work, and leave the pay out." Cash $15.

**Why the others are weaker.**
- B: no preference reads as no homework, and a desk wants someone who chose it.
- C: it is about prestige and pay, not the work, and it would fit any candidate at any bank.

**Notebook page**
- The interview question: "Why this desk, and not another one?"
- What a good answer shows: you know what the desk does all day, you can tie it to something you have done and
  liked, and you have talked to people who do the job.
- How to answer it: name the desk; give one specific thing about its work that suits you, with evidence (a
  project, a course, the level you kept replaying); quote something you learned from a person on it; say what you
  still want to learn.

### B.9 Summary

| # | id | Opens | Floors | Hidden place | Strong | Others |
|---|---|---|---|---|---|---|
| 1 | `page-on-the-printer` | badge | 2 → B | opens the basement | A $40 | B weak $15, C breach $0 |
| 2 | `read-it-back` | Level 1 passed | 1 → 2 | — | A $40 | B weak $15, C breach $0 |
| 3 | `the-tip` | floor 4 open | 1 → 4 | — | A $40 | B breach $0, C weak $15 |
| 4 | `missing-before-the-number` | floor 3 open | 3 → R | opens the roof | A $40 | B breach $0, C weak $15 |
| 5 | `at-mid-or-nothing` | Level 6 passed | 3 | — | A $40 | B weak $15, C weak $15 |
| 6 | `bonds-or-options` | floor 4 open | 4 → 2, 3 → 4 | — | A $40 | B weak $15, C weak $15 |

The strong answer is listed as A here for reading; **shuffle the three choices on screen with a seed fixed per
save**, so the first button is not always right.

---

## C. Rumours

A rumour is one extra line a colleague says after their usual small talk, once its condition holds. It stops
being said when its target is found or its quest has started. Each cash rumour names a floor, a room and a kind of
furniture; there must be a cash spot matching it (F).

**Where the cash is.** The 16 existing amounts stay; each moves into furniture. See `src/game/office.js` for tile coordinates.

| Floor | Spot (room, furniture) | $ | | Floor | Spot (room, furniture) | $ |
|---|---|---|---|---|---|---|
| Lobby | plant beside the reception counter | 5 | | Options | bookshelf left of the elevator | 20 |
| Lobby | shelves behind the tailor's stall | 20 | | Options | quiet room, sofa | 20 |
| Lobby | plant in the far window corner | 10 | | Options | plant on the left wall | 20 |
| Lobby | sofa in the right-hand seating group | 5 | | Options | plant by the window | 10 |
| Bonds | kitchen, cupboard | 10 | | Executive | boardroom, under the table | 20 |
| Bonds | meeting room, under the table | 20 | | Executive | assistant's office, filing cabinet | 10 |
| Bonds | printer corner, filing cabinet | 20 | | Executive | waiting area, sofa | 20 |
| Bonds | plant by the bottom-left window | 10 | | Executive | corner office, sofa | 50 |
| Basement | archive, filing cabinet | 30 | | Roof | planter | 20 |
| Basement | mail room, parcel shelf | 20 | | Roof | bench | 30 |

Search lines: found, "You search the {furniture}. {amount}, folded small. Yours now."; empty, "You search the
{furniture}. Nothing this time."

**Rumour lines**

| Speaker | When | Line | Points at |
|---|---|---|---|
| Hugo | has badge | "Otis waters the plant by his counter every morning and never looks in the pot. I'm just saying." | cash: lobby, plant by reception |
| Bea | has badge | "Rosa says somebody from recruiting tucks money behind her shelves for candidates. She also swears she is too busy to look." | cash: lobby, tailor's shelves |
| Otis | has badge | "Recruiting hides a few dollars in those window sofas for candidates. I see them do it at seven. I see nothing after that." | cash: lobby, right-hand sofa |
| Joon | floor 2 open | "Nobody has opened the cupboard under the coffee machine since the spring. Could be anything in there." | cash: bonds, kitchen cupboard |
| Leo | floor 2 open | "When I was a candidate, somebody had taped a twenty under the meeting-room table for whoever looked. The desk still does it." | cash: bonds, meeting room table |
| Farah | floor 2 open | "Somebody keeps leaving pages on the printer. One day it will be something that matters." | quest 1 start |
| Farah | quest 1 done | "The filing cabinets by the printer are where things go to be forgotten. Not only paper." | cash: bonds, printer-corner cabinet |
| Bea | Level 1 passed | (quest 2, step 1 line) | quest 2 start |
| Bea | Level 2 passed, quest 1 not started | "Our old trade tickets live in the basement archive. There is a button for it in the elevator, once your badge has been let in. Ask the bond desk about their confidential bin." | basement, quest 1 |
| Tess | floor 3 open | "Pilar is worried about Mateo. Ask her. She is in the quiet room." | quest 4 start |
| Tess | quest 4 started | "In my first week Pilar told me the quiet-room sofa is where this desk hides its candidate money. I have never had the nerve to dig in front of her." | cash: options, quiet-room sofa |
| Dmitri | Level 6 passed | (quest 5, step 1 scene) | quest 5 start |
| Dmitri | quest 5 done | "Traders hide things in books because they think sales never read. Try the shelves left of the elevator." | cash: options, left bookshelf |
| Mateo | quest 4 done | "Check the planters up here. The night team hides a few dollars for whichever candidate finds the roof. Tradition." | cash: roof, planter |
| Walt | basement open | "Third cabinet in the archive sticks. Things that stick get left alone. That is all I will say." | cash: basement, archive cabinet |
| Vikram | floor 4 open | "The boardroom gets cleaned on Fridays. It is not Friday. Look under the table." | cash: executive, boardroom table |
| Emil | floor 4 open | (quest 6, step 1 lines) | quest 6 start |
| Emil | quest 6 done | "Gwen hides the biggest candidate envelope in her own sofa. If she invites you to sit, check the cushions. Discreetly." | cash: executive, corner-office sofa |
| Hugo | floor 4 open | (quest 3, step 1 lines) | quest 3 start |

Not every cash spot has a rumour: the unhinted ones reward players who search everything. When a person has two
rumours whose conditions both hold, say the first in table order.

---

## D. Lobby stalls and merch

Four stalls replace the single shop. Each sells only its own items; the mirror still changes what you wear.
Rosa keeps her thing id `shop`, her name and her business name. All four business names are invented.

| Thing id | Person · business | Sells | Lines |
|---|---|---|---|
| `shop` | Rosa · The Spare Button (tailor) | outfits | Before the offer: "Looking the part never lost anyone an interview. Have a look. Everything is paid for with your own cash." · After: "The new intern! You will want something that survives a twelve-hour day." · Cannot afford: "Not yet. Pass another desk and come back; I will keep it on the rail." |
| `barber` | Sal · The Sharp Ratio (barber) | hair style, hair colour | Before: "Sit, sit. Traders notice two things: a bad price and a bad haircut. I can only fix one." · After: "An intern's cut? Short at the sides, and long enough on top to pull at when the market turns." · Cannot afford: "No cash, no chair. Sal has a risk limit too." |
| `accessories` | Yuki · Tick & Tie (accessories) | accessories | Before: "One good detail is enough. Two is a statement. Three, and you are in sales." · After: "Congratulations. The lanyard is compulsory now, I'm afraid. Everything else is a choice." · Cannot afford: "It will still be here. Unlike most prices in this building." |
| `merch` | Nell · The Wren's Nest (firm merchandise) | Tallgrass & Wren merch (table below) | Before: "Everything with the wren on it. Candidates buy the mug, interns buy the hoodie, and managing directors get the umbrella for free, which tells you how this place works." · After: "An intern! You are allowed to wear the fleece without irony now." · Cannot afford: "The wren does not do credit. Come back when a desk has passed you." |

**Merch items** (all carry the firm's wren mark; drawn in code like every other item):

| Item id | Display name | Avatar slot | Price |
|---|---|---|---|
| `tw-hoodie` | Tallgrass & Wren hoodie | outfit | $45 |
| `tw-fleece` | Trading-floor fleece vest | outfit | $55 |
| `tw-cap` | Wren cap | headwear | $20 |
| `tw-tote` | Canvas tote bag | accessory | $20 |
| `tw-mug` | Wren travel mug | accessory | $15 |
| `tw-umbrella` | Firm umbrella | accessory | $25 |
| `tw-lanyard` | Green-and-gold lanyard | accessory | $20 |

Seven items, **$200** in all. With the headwear items and the portable speaker sold by Yuki, the shop has 32 items
costing **$1,240**; guaranteed cash is **$1,280** (section E).

---

## E. Cash and the economy

| Source | Amount | Notes |
|---|---|---|
| Level first passes (8 × $60) | 480 | once per level |
| Offer | 250 | once |
| Found cash | 470 | 24 spots in furniture, including the basement and roof |
| Drill first passes | 100 | $20 / $30 / $50 |
| Drill new bests | up to 45 | $5, at most 3 per tier |
| Quests | 30 to 240 | strong $40, weak $15, breach $0; two quests have no breach choice |
| Level new bests | $10 each | only when a later pass beats the score already paid for |
| **Guaranteed** (see below) | **1,280** | |
| **Most, without level new bests** | **1,585** | |
| Shop total | **1,240** | 32 items |

- **Guaranteed cash** is what a player has who does everything but never passes drill tier 3, never sets a new
  best and picks the lowest-paying choice in every quest: 480 + 250 + 470 + 50 (T1 + T2) + 30 = **$1,280**.
  Requirement: **shop total ≤ guaranteed cash**, so everything can always be bought. $1,240 ≤ $1,280 holds, with
  $40 to spare. Without any drill pass the guarantee is $1,230, so the tier 1 and tier 2 passes are part of it.
- A player who answers every quest well and passes all three drill tiers has $300 more than the shop costs ($345
  with every drill new best, as in the table).
  That is deliberate: the reward for the strong answers is buying the wardrobe sooner, not a second wardrobe.
- Quest and drill cash is the player's own money, like all cash. Nothing here can be farmed: quests pay once,
  drill first passes pay once, drill new bests are capped.
- Who pays: Mo for the drill; the person named in each quest outcome. None of it is "the desk's" money.

---

## F. Acceptance tests

Drill
- For every family and tier, over 2,000 seeds: operands inside the stated ranges; the answer has at most 4
  decimal places; `choice` questions have 4 distinct options with exactly one correct; no prompt repeats within a
  round.
- Every worked example in A.3 is reproduced by the checking function (typed as shown, with and without commas).
- Normalisation: `1,250`, `1250`, `$1,250`, `1250.0` all pass for 1250; `−20` and `-20` both pass for −20; `20`
  fails for −20; `0.875` fails for "as a percentage" 87.5.
- `within5`: for 25,324, 24,058 and 26,590 pass; 24,057 and 26,591 fail.
- Tier mix matches A.4 exactly; scores are whole numbers 0–9,000; pass rules as stated; T3 net can go negative
  and the score stays 0.
- Payments: first pass once per tier; new best only on a passing run that beats every earlier score for the tier
  (failed runs included), after the first pass, at most 3 per tier; a fail pays nothing.

Quests and places
- Each quest: its opening condition, its steps in order, exactly three choices with one strong; cash 40 / 15 / 0
  as in B.9; paid once; the notebook page is granted for every choice.
- The basement is not in the panel or directory before quest 1 reaches step 3, and is after, for all three
  choices. The roof opens only after Pilar's line and then the bookshelf search, in that order.
- Every new person and every cash spot is reachable; every cash rumour in C has a matching spot.
- A fresh player can reach the offer without starting a quest, a drill or a search. No quest, drill or purchase
  changes any level or exam score or `examOffer`.
- Economy: shop total ≤ guaranteed cash as defined in E, computed from the data, not typed in.
