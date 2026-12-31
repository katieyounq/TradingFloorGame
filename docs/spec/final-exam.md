# Final exam design and calibration

This is the precise specification behind `src/game/finalExam.js`. `src/contracts.js` defines the API; this file
defines the numbers. Calibration used a 3,000-seed simulation that reuses the engine's own pricing.

## 1. Opening market (seeded)
- Treasury curve (whole bp): 2y 325–475; 2s10s −30 to +80; 5y = 2y + 0.55 × slope; 30y = 10y + 10 to 40.
- Northwind 5y corporate spread 120–170 bp. CDX IG 5y 50–70 bp.
- TFX index 4,800–5,200. ATM vol 15–22% (whole points), skew 0.5 via `skewVol`, r = 2y yield, q = 1.5%.
- 10y coupon = `auctionCouponRate(10y)`; corporate coupon = `auctionCouponRate(5y + spread)`; bonds priced with `bondPrice`.
- Calls: strike = spot rounded up to the nearest 25; 30 calendar days to expiry. Time to expiry falls linearly
  through the session so exactly one calendar day of theta has passed by 16:00 (years = (30 − hour/8)/365, hour 0–8).

## 2. Opening book
- 10y Treasury: long, face drawn from $6 / 8 / 10 / 12 / 14mm (DV01 ≈ $820 per bp per $1mm).
- Northwind 5y corporate: long $5mm (DV01 and CS01 each ≈ $2,140 per bp).
- Calls: short 15, 20 or 24 contracts (vega ≈ $9k–14.2k per vol point; theta $2.9–4.8k/day for 20 calls, median $3.8k).
- Delta hedge: long index units = round(contracts × call delta). Multiplier $100 per index point (options and index units).

## 3. Limits
- DV01: |Treasuries + corporate| ≤ $12,000 per bp.
- CS01: |corporate − CDX protection| ≤ $3,000 per bp. CDX P&L for a protection buyer = notional × 4.5 (fixed RPV01) × Δspread.
- Delta ±5 index units. Vega ±$15,000 per vol point.
- Single name: Northwind ≤ $5mm while BBB or BBB−; ≤ $2mm once BB+.
- Daily loss (stop) $350,000: when P&L < −$350k the book is flattened at bid/ask; remaining events still play but
  their decisions score 0 and the risk component is 0.
- The $14mm days, and some $12mm days at low yields, open over the DV01 limit (~26% of days); the morning report
  says it came from an overnight client trade.

## 4. Bid/ask (half-spread paid per trade)
- Treasuries 1/128 point = $78.13 per $1mm. Client trade at mid ∓ 1/32 in your favour ($312.50 per $1mm edge, no cost).
- Corporate: 2.5 bp of spread at BBB, 5 bp at BBB−, 10 bp at BB+; cost = face × half-spread × modified duration.
- CDX 0.25 bp × 4.5 = $112.50 per $1mm. Index units 0.5 point = $50 per unit.
- Calls: 0.25 vol point × vega; 0.5 vol point once ATM vol is ≥ 3 points above the open.

## 5. Timeline and ordering
- Templates: 50% "FOMC day" (CPI, then FOMC); 50% "Payrolls Friday" (payrolls, then Fed Chair remarks).
- Slots: 08:30, 09:45, 10:30, 11:30, 12:30, 14:00, 14:45, 15:30; close 16:00.
- Slot 1 data release. Slots 2–5: three of {downgrade, equity shock, geopolitics, client}, shuffled, with the quiet
  hour at slot 4 or 5 (50/50). Slot 6 Fed. Slot 7 the remaining unscheduled event. Slot 8 late-day move.
- Each event draws u, d, x ∈ [0,1) when the day is created; the market path never depends on the player's choices.
- Display rounding: whole bp; index to 0.01%; vol to 0.1 point.

## 6. Moves
Y(a; f2, f5, f30) = 10y moves a bp, 2y f2·a, 5y f5·a, 30y f30·a. s = issuer spread move (bp).

Scheduled events (player decides BEFORE the move; sees consensus, probabilities, ranges and the book's P&L for each
outcome at u = 1):

| Event | Outcome (prob) | Yields | s | CDX | Index % | Vol pts |
|---|---|---|---|---|---|---|
| CPI | hot (.35) | Y(8+10u; 1.3, 1.15, 0.7) | +2u | +1 | −(0.8+u) | +(1+1.5u) |
| CPI | in-line (.30) | Y(−3+6u; same) | 0 | 0 | −0.3+0.6u | −1 |
| CPI | cool (.35) | mirror of hot | −2u | −1 | +(0.8+u) | −(1+u) |
| Payrolls | strong (.35) | Y(6+9u; 1.2, 1.15, 0.75) | −1 | −1 | −0.6+u | −0.5+1.5u |
| Payrolls | in-line (.30) | Y(−3+6u; same) | 0 | 0 | ±0.3 | −1 |
| Payrolls | weak (.35) | Y(−(6+9u)) | +2+3u | +1+2u | −(0.5+u) | +(1+u) |
| FOMC | hawkish hold (.40) | 2y +5–12; 5y 0.9×, 10y 0.6×, 30y 0.4× of 2y | +2u | +1 | −(0.5+u) | +(0.5+u) |
| FOMC | dovish hold (.40) | mirror of hawkish | −1 | −1 | +(0.5+u) | −(1+u) |
| FOMC | surprise hike / cut (.10 each) | 2y ±15–25; 5y 0.75×, 10y 0.5×, 30y 0.3× | +5 / −2 | +3 / −2 | hike ∓(1.5+u); cut +(1+u) | +(2+2u) |
| Fed Chair | hawkish / dovish (.5 each) | half the FOMC hawkish/dovish moves | ±1 | 0 | ∓(0.25+0.5u) | ±0.5 |

Unscheduled events (market moves FIRST, then the player responds):
- Downgrade: d < .5 fallen angel BBB→BB+, s +45 to +80; otherwise one notch BBB→BBB−, s +15 to +30. Both: CDX +1,
  Treasuries −0 to −1 bp, index −0 to −0.2%.
- Equity shock: x ≥ .3 sell-off: index −(2+2u)%; vol +1.8×|index%| + (d−.5)×2 (≈ +3 to +8); Y(−(3+5u); 1.2, 1.1,
  0.8); s +8 to +20; CDX +5 to +12. Otherwise squeeze: index +1.5 to +2.5%; vol −1 to −2; yields +2 to +5 all
  tenors; s −3 to −7; CDX −2 to −4.
- Geopolitics: x ≥ .35 flight to quality: Y(−(8+7u); 0.9, 1.0, 0.85); s +3 to +10; CDX +2 to +6; index −0.5 to
  −1.5%; vol +1 to +3. Otherwise de-escalation: 10y +5 to +10 (same factors); s −3 to −7; CDX −2 to −4; index +0.5
  to +1.5%; vol −1 to −2.
- Quiet: yields ±2 bp; index ±0.3%; vol 0 to −0.5; theta accrues.
- All events: index moves are simple % (spot × (1 + %/100)); moves are rounded to display precision before they are
  applied; ATM vol is floored at 8%; CDX is marked against the open with cash booked on each trade.
- Client: no market move; 50% the client sells you $10mm of an off-the-run 5y Treasury, 50% buys $10mm from you.
- Late-day move: f = ±(0.3 + 0.3u) (positive "reversal", negative "accelerates into the close", 50/50); moves are
  −f × the day's cumulative move so far in index %, 10y (applied parallel), ATM vol and CDX; issuer spread moves with
  CDX. If the index has moved less than 1% on the day: index ±(0.5 + 0.5u)% in a random direction.

## 7. Choices (sizes computed from the state at decision time; a choice that trades nothing grades as hold)
- Data and Fed events: hold; cut DV01 by half (sell round(DV01/2 ÷ 10y DV01 per $1mm) $mm of 10y, min 1); go
  DV01-flat with the 10y (can leave you short the 10y). Data releases add "Sell all the corporate" (wrong tool); Fed
  events add "Buy back all calls and re-hedge delta".
- Downgrade: hold; sell down to the single-name limit (fallen angel) or sell half (one notch); sell all; buy
  CS01-matched CDX IG protection.
- Equity shock: hold; re-hedge delta; buy back half the calls and re-hedge; buy back all the calls and re-hedge.
- Geopolitics: hold; cut DV01 by half; add $5mm 10y; sell the corporate.
- Quiet: hold; re-hedge delta; sell 10 more calls and hedge them; flatten everything.
- Client: decline; take it and hold; take it and hedge with DV01-matched 10y (round(10 × 5y DV01 ÷ 10y DV01) ≈ $5mm).
- Late-day move: hold; re-hedge delta; square up for the close (re-hedge delta and bring DV01 to 75% of the limit);
  add $5mm 10y.
- Sizing rules: cut half and square-up trade in the direction that reduces |DV01| (cut half: at least $1mm);
  DV01-flat has no minimum and may trade nothing; one-notch "sell half" is exactly half ($2.5mm). Client: the
  off-the-run 5y coupon = auctionCouponRate(opening 5y). After a stop-out the only choice is hold: 0 points, shown
  as "not scored". Labels say "(nothing to trade)" when the quantity is 0. When the $1mm minimum of cut half would
  overshoot DV01-flat, the label reads "Trim DV01 (smallest trade, overshoots flat)" (trade and grade unchanged).

## 8. Grading (decision time only, never on the outcome)
Stress loss S = worst P&L across a scenario set, fully repriced, no time passing:
- scheduled events: that event's outcomes at u = 1;
- unscheduled events: rates up (+12 bp, 30y +10; s +5; CDX +2; index −1%; vol +1), rates down (−12 bp; 0; 0; +1%;
  −1), risk-off (yields 0 — must stay 0; s +25; CDX +8; index −3%; vol +5), risk-on (+8 bp; s −10; CDX −5; +2.5%; −2).

U = −cost − 0.10·max(0, S − 0.5H) − 0.50·max(0, S − H) − 0.05·max(0, S − S₀) − 50,000 × (limits breached after)
where H = max(0, 350,000 + current P&L), S₀ = stress before the choice, cost negative for client edge, limits =
DV01, CS01, delta, vega, single-name.
- Best: U = max U among choices (ties all best).
- Ok: minimum breach count among the choices and U ≥ U_best − max(2,500, 0.2·|U_best|).
- Poor: everything else.
Feedback returns { cost, stressBefore, stressAfter, headroom, breachesAfter[] } plus a one-line reason led by the
dominant term (breach > cost > stress). One-notch CDX reason must say it "hedges market-wide spreads, not Northwind's
own risk". Reasons name the worst scenario before and after, with fixed clauses for "DV01-flat is
not curve-flat" and "your delta was offsetting the worst case".

## 9. Score
score = round(9999 × (0.45·D + 0.20·R + 0.15·P + 0.20·Q)); D = decision points ÷ 16 (best 2, ok 1, poor 0);
R = max(0, 1 − b/4), b = decisions after which any limit is still breached (R = 0 after a stop-out);
P = clamp(0.5 + P&L ÷ 700,000, 0, 1); Q = correct ÷ 3. Grades: A ≥ 8,500, B ≥ 7,000, C ≥ 5,500, D ≥ 4,000, F.

Calibration targets (tests over ≥ 3,000 seeds):

| Policy | Target | Simulation | Game results |
|---|---|---|---|
| Perfect decisions + 3/3 quiz | mean ≥ 8,600, ≥ 90% A | 8,857, 95% A | 8,828, 95.2% A |
| Simple rules + 85% quiz | mean 7,400–8,300 | 7,850 | 7,819 |
| Always the most expensive choice | mean 5,200–6,500 | 5,726 | 5,758 |
| Random choices + random quiz | mean 4,300–5,300, A ≤ 0.5% | 4,768, 0 A | 4,823, 0% A |
| Do nothing | mean ≤ 4,000 | 3,413 | 3,359 |

Simple rules: cut half before an event if DV01 > 75% of limit; sell to the limit on a fallen angel; buy back half
the calls if vega > 80% of limit, else re-hedge if |delta| > 3; take and hedge client trades; cut DV01 by half on the
geopolitical headline if DV01 > 75% of the limit; otherwise hold.
Stop-out rates: perfect ≤ 3.5% (built 3.2%); simple rules ≤ 6% (built 5.2% over 12,000 seeds);
do nothing 8–15% (built 11.6%).

## 10. Quiz (built after the close from the player's own numbers)
One question from each family, choosing only valid ones; 4 choices each.
- A. Risk number: DV01 just after the 08:30 decision (only when |DV01| ≥ $1,000; sign shown); vega after the equity shock; or the calls' break-even move at the
  open √(2|θ|/Γ) in index points. Distractors ×0.5, ×1.5, ×2, rounded to $100 or 5 points, distinct, ascending.
- B. P&L explanation: "Your option book made/lost $X today: which Greek explains most of it?" (delta, gamma, theta,
  vega), "before bid/ask". Attribution per event with Greeks at the start of each move: Δ·ΔS, ½Γ·ΔS², θ·Δt, vega·Δσ;
  the explanation includes an "other (higher-order)" residual line. Ask only if the largest component ≥ 1.5× the
  second; otherwise "which tenor moved most" (scheduled events first, then any event, then the whole day, then
  "which tenor moved least").
- C. Why: downgrade with the corporate held ("Northwind fell $X while Treasuries didn't move. Why?" — the spread
  jumped; distractors: longer duration than the 10y (false, ~4.4 vs ~8), the Treasury hedge was too small, lower
  coupons); hot CPI or hawkish Fed ("Which tenor moved most?" — from realised moves, normally the 2y); in-line print or
  dovish hold ("Why did vol fall?" — the event premium came out); CDX bought on the downgrade ("You bought CDX IG
  protection after the downgrade. What does it protect you against?" — market-wide spread moves, not Northwind's own
  news; the explanation notes it was bought after the jump).

## 11. Other notes
- Pre-event views must not expose the realised move: { time, kind, phase: 'pre' | 'post', headline, outcomes:
  [{ name, prob, rangeText }] }.
- The late-day move is computed at runtime from cumulative moves.
- markBook also returns cs01, theta, singleName, stressLoss and headroom.
