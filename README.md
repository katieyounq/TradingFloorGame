# Trading Floor: Rookie Year

A browser game that teaches how a bank's bond and equity-options desks work. You play a rookie trader: each level
teaches one concept in a short lesson, then you trade on it, scoring P&L without breaking your risk limits. A final
exam puts you through a full trading day.

![Demo](docs/media/demo.gif)

## What it teaches

**Bond desk**

| Level | You do | You learn |
|---|---|---|
| 1. Price Check | Call the price move of a $1mm Treasury when its yield moves; size the P&L | Price vs yield, DV01, 32nds quoting |
| 2. Yield Hunter | Pick the highest-yielding bond: same-issuer traps, then corporates priced off a Treasury curve | YTM vs coupon, credit spreads, break-even default rate |
| 3. Rate Shock | Build a $10mm portfolio to a yield target inside a DV01 limit, then face four shocks incl. a bear steepener | Duration, DV01, convexity, carry vs risk |
| 4. Curve Trader | Trade steepeners/flatteners on real Treasury curves (FRED, 1994–2022) with the macro context of the day | The yield curve, DV01-neutral curve trades, what happened next |

**Options desk** (fictional TFX 500 index, European options)

| Level | You do | You learn |
|---|---|---|
| 5. Payoff Puzzle | Match payoff and profit charts to positions, up to spreads and straddles | Calls, puts, payoff vs profit, breakevens |
| 6. Price the Option | Quote bid/ask to uninformed and informed customers | Black-Scholes, volatility, adverse selection |
| 7. Greek Gym | Keep delta, gamma and vega inside target bands for 12 days | The Greeks in desk units |
| 8. Hedge or Die | Delta-hedge a short option for 5 days under a risk limit and a cost budget | Gamma vs theta, break-even move, P&L attribution |

**Final exam: The Trading Day** — inherit a book (Treasuries, a BBB corporate bond, short index calls), face eight
headlines (CPI or payrolls, the Fed, a downgrade, an equity shock, a client trade...), decide before scheduled numbers
and after surprises, and get graded on the information you had, not on luck. Ends with a report card, a quiz built from
your own day, and a 0–9,999 score.

| | |
|---|---|
| ![Desk select](docs/media/desks.png) | ![Rate Shock](docs/media/rate-shock.png) |
| ![Hedge or Die](docs/media/hedge-or-die.png) | ![Exam score](docs/media/exam-score.png) |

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
finite-difference Greeks) and every level's calibration by simulation over hundreds to thousands of seeds.

## How it was built

Plain HTML, CSS and JavaScript (ES modules), no framework, no runtime dependencies, a strict Content Security Policy.
The engine (finance math, simulators, game rules) is pure functions behind one contract (`src/contracts.js`); the UI
only formats and displays. See [the final exam specification](docs/spec/final-exam.md) for the scenarios, scoring and calibration.

Data: US Treasury yields (Board of Governors of the Federal Reserve System, H.15), retrieved from FRED, Federal
Reserve Bank of St. Louis. Curve Trader uses these historical curves; other levels use simulated markets.
