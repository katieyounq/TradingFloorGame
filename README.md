# Trading Floor: Rookie Year

You walk into Tallgrass & Wren, a fictional bank, as an applicant. Work your way up the building (the bond desk,
the options desk, the head of trading's office) and leave with an internship offer. Every desk teaches real sales
and trading skills: a mentor explains a concept, you trade on it, and you score P&L without breaking your risk
limits.

![Demo](docs/media/demo.gif)

| | |
|---|---|
| ![Title screen](docs/media/title.png) | ![Character creator](docs/media/creator.png) |
| ![The lobby](docs/media/lobby.png) | ![A mentor on the bond desk](docs/media/mentor.png) |
| ![A level in play](docs/media/level.png) | ![The final exam](docs/media/exam.png) |
| ![Interview notebook](docs/media/notebook.png) | ![The internship offer](docs/media/offer.png) |

## How to play

- **Make your character** (woman, man or non-binary, then any hair, outfit and accessories, and a name
  for your badge if you want one) and walk in. The
  recruiter in the lobby gives you a visitor badge.
- **Walk** with the arrow keys or WASD, or tap where you want to go. **Space or Enter** talks to the person next to
  you, or searches the furniture you are facing. The **Floor directory** lists everyone on the floor as buttons, so
  the whole game can be played by keyboard or with a screen reader.
- **Take the elevator** to the floors your badge allows. Each mentor gives you a level; passing it opens the next.
- **Earn and find cash.** Recruiting adds to your candidate allowance each time you pass a level, and cash is hidden
  in the furniture (colleagues' rumours say where to look). Spend it at the lobby stalls. Cash buys clothes, never
  scores.
- **Finish the final exam with a C or better without being stopped out** to get the offer. Progress saves in your
  browser, and any level can be replayed from its mentor.

### The building

| Floor | What's there |
|---|---|
| Lobby | The recruiter and security; stalls for outfits, hair, accessories and firm merch; a mirror to change your look or name; a coach who runs timed mental math drills in the style of trading interviews |
| Bond desk | Four mentors, Levels 1–4 |
| Options desk | Four mentors, Levels 5–8 |
| Executive floor | The head of trading and the final exam |
| Hidden floors | A basement and a roof terrace, opened by exploring |

Six side quests are hidden around the building. Each ends in a choice that mirrors a behavioural interview question
(owning a mistake, keeping information confidential, teamwork under pressure, handling a client), and adds a page
to your interview notebook explaining what a strong answer shows. The notebook also keeps a dictionary of the
terms you have learned.

## What it teaches

**Bond desk**

| Level | You do | You learn |
|---|---|---|
| 1. Price Check | Call the price move of a $1mm Treasury when its yield moves; size the P&L | Price vs yield, DV01, 32nds quoting |
| 2. Yield Hunter | Pick the highest-yielding bond: same-issuer traps, then corporates priced off a Treasury curve | YTM vs coupon, credit spreads, break-even default rate |
| 3. Rate Shock | Build a $10mm portfolio to a yield target inside a DV01 limit, then face four shocks including a bear steepener | Duration, DV01, convexity, carry vs risk |
| 4. Curve Trader | Trade steepeners and flatteners on real Treasury curves (FRED, 1994–2022) with the macro context of the day | The yield curve, DV01-neutral curve trades, what happened next |

**Options desk** (fictional TFX 500 index, European options)

| Level | You do | You learn |
|---|---|---|
| 5. Payoff Puzzle | Match payoff and profit charts to positions, up to spreads and straddles | Calls, puts, payoff vs profit, breakevens |
| 6. Price the Option | Quote bid and ask to uninformed and informed customers | Black-Scholes, volatility, adverse selection |
| 7. Greek Gym | Keep delta, gamma and vega inside target bands for 12 days | The Greeks in desk units |
| 8. Hedge or Die | Delta-hedge a short option for 5 days under a risk limit and a cost budget | Gamma vs theta, break-even move, P&L attribution |

**Final exam: The Trading Day.** Inherit a book (Treasuries, a BBB corporate bond, short index calls), face eight
headlines (CPI or payrolls, the Fed, a downgrade, an equity shock, a client trade...), decide before scheduled
numbers and after surprises, and get graded on the information you had, not on luck. It ends with a report card,
a quiz built from your own day and a 0–9,999 score.

Every term has a "?" next to it that opens a plain-English definition with a worked example, and a full glossary
is available from the title screen.

## Run it

ES modules need a local web server (browsers block them on `file://`):

```bash
python3 -m http.server 8000 --bind 127.0.0.1     # then open http://localhost:8000
```

No install, no dependencies, no network calls while playing. Progress is saved in your browser only.

## Test

```bash
node --test tests/              # Node 18 or newer; runs the finance and gameplay tests
```

Tests check every finance formula against reference values (Hull's textbook examples, FRED data, put-call parity,
finite-difference Greeks), every level's calibration by simulation over hundreds to thousands of seeds, the
drill's answers, the economy (guaranteed earnings cover every item in the shop) and that all story text is
complete.

## How it was built

Plain HTML, CSS and JavaScript (ES modules), no framework, no runtime dependencies, a strict Content Security Policy.
The engine (finance math, market simulators, the office map, movement and career rules) is pure functions behind
one contract (`src/contracts.js`); the UI only formats and displays. Saved games are treated as untrusted input and
validated on load. See [the final exam specification](docs/spec/final-exam.md) and
[the lobby drills and quests specification](docs/spec/lobby-drills-and-quests.md) for the scenarios, scoring and
calibration.

Data: US Treasury yields (Board of Governors of the Federal Reserve System, H.15), retrieved from FRED, Federal
Reserve Bank of St. Louis. Curve Trader uses these historical curves; other levels use simulated markets.
