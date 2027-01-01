# Glossary — the single source of truth for every explanation in the game

Financial conventions:
- Prices are per 100 face.
- Yields are compounded semi-annually for Treasuries.
- DV01 is positive for a long bond.
- Theta is per calendar day and vega is per vol point.
- Delta is in index units, and gamma is in index units per index point.

Numbers in examples are game-like and rounded. A "≈" means rounded, not a different formula.

Format per term: `### id: …`, then Title, Body and an optional Example. An id never changes once used, because the
"?" buttons point at it. Words in *italics* inside a Body are other glossary terms; link them to their entries.

---

## How to read this (Level 1 lesson box)

**Title:** How to read a bond price

**Body:**
- **Prices are per 100 of face:** what the bond costs for every $100 it repays at maturity. To get dollars, take
  price ÷ 100 × face: 99.5 on $1mm face is $995,000.
- **A point** is 1 on that scale, i.e. 1% of face: $10,000 on $1mm.
- **Treasuries are quoted in 32nds of a point:** 99-16 means 99 + 16/32 = 99.5, and a "+" adds half a 32nd
  (99-16+ = 99.515625). One 32nd on $1mm is $312.50.
- **Yields move in basis points (bp):** 1 bp = 0.01%.
- **DV01** is the dollars a position makes when its yield falls 1 bp.
- **Size P&L either way:** price change × face ÷ 100, or DV01 × bp moved.

**Example:** You are long $1mm face of a 30-year Treasury at 99-16, and its DV01 is about $1,500 per bp. Its yield
rises 5 bp, and the price falls about 24/32 (0.75 points) to 98-24.
- Way 1: 0.75 × $1mm ÷ 100 = $7,500 lost.
- Way 2: $1,500 × 5 bp = $7,500 lost.
- Both give the same answer.

---

## Bond basics

### id: bond
Title: Bond
Body: A loan you can buy and sell. The borrower (the issuer) pays you fixed interest, the *coupon*, and repays the
*face* amount at *maturity*.
Example: A 10-year Treasury with a 4% coupon pays $40,000 a year (in two $20,000 halves) on $1mm face and repays
$1mm in 10 years.

### id: treasury
Title: Treasury
Body: A bond issued by the US government. Treated as free of *default* risk, so other bonds are priced as a Treasury
*yield* plus a *credit spread*.

### id: corporate-bond
Title: Corporate bond
Body: A bond issued by a company. It yields more than a *Treasury* of the same *maturity* because the company could
*default*; the extra is the *credit spread*.
Example: Northwind Industrial's 5-year bond yields the 5-year Treasury's 4.17% plus a 150 bp spread = 5.67%.

### id: face
Title: Face (face value)
Body: The amount a bond repays at maturity, and the size of a position. Coupons and prices are worked out from it.
"$1mm face" means the bond repays $1 million.
Example: Long $10mm face of a 10-year means you own bonds that repay $10 million in 10 years.

### id: mm
Title: $mm
Body: Trader shorthand for millions of dollars. $1mm = $1,000,000; $5mm = $5,000,000.

### id: maturity
Title: Maturity
Body: The date a bond repays its face. Also used for the time left until then: a "2-year" or "30-year" bond. Traders write it short: 2y, 10y, 30y.

### id: coupon
Title: Coupon
Body: The fixed interest a bond pays each year, as a % of face. Treasuries pay it in two halves, every six months.
Example: A 2.875% coupon on $1mm face pays $28,750 a year: $14,375 every six months.

### id: price-per-100
Title: Price per 100 face
Body: Bond prices are quoted as what you pay for every $100 of face. Dollars = price ÷ 100 × face.
Example: A price of 98.33 on $1mm face costs $983,300.

### id: par
Title: Par
Body: A price of exactly 100, i.e. the face value. A bond trades at par when its *yield* equals its *coupon*.
Example: Rate Shock's Treasuries are issued at par: a 10-year with a 4.34% coupon, priced at 100, yields 4.34%.

### id: discount-premium
Title: Discount and premium (bonds)
Body: A bond priced below 100 trades at a discount: its yield is above its coupon, because you also gain the climb
back to 100. A bond priced above 100 trades at a premium: its yield is below its coupon.
Example: A 5-year with a 1.625% coupon at 91.38 yields 3.52%. A 5-year with a 6.25% coupon at 112.81 yields only
3.44%.

### id: point
Title: Point (bond price)
Body: One unit of a bond price, i.e. 1% of face. On $1mm face, one point is $10,000.
Example: A price move from 99.10 to 98.33 is −0.77 points: −$7,700 on $1mm.

### id: thirty-seconds
Title: 32nds (Treasury quotes)
Body: Treasury prices are quoted in 32nds of a point. The number after the dash is 32nds, and a "+" adds half a
32nd. One 32nd on $1mm face is $312.50.
Example: 99-03 = 99 + 3/32 = 99.09375. 98-10+ = 98 + 10.5/32 = 98.328125.

### id: basis-point
Title: Basis point (bp)
Body: One hundredth of a percent: 1 bp = 0.01%. Yields, spreads and yield moves are quoted in bp.
Example: A yield rising from 2.98% to 3.07% has moved +9 bp.

### id: long-short
Title: Long and short
Body: Long means you own something and gain if its price rises. Short means you have sold it (or owe it) and gain
if its price falls.
Example: Long a Treasury: you gain when yields fall. Short 20 calls: you gain if they lose value.

### id: pnl
Title: P&L
Body: Profit and loss: how much money a position or book has made (+) or lost (−) since a starting point, such as
the open.

### id: yield
Title: Yield
Body: The annual return a bond pays if bought at today's price, as a %. Price and yield move in opposite
directions: when yields rise, prices fall. In this game, "yield" on a bond means its *yield to maturity*.

### id: price-yield
Title: Price vs yield
Body: A bond's payments are fixed. If new bonds offer a higher yield, yours is worth less, so its price falls; if
yields fall, its price rises. Longer bonds move more for the same bp change.
Example: +9 bp on a 10-year moves the price from 99.10 to 98.33. The same +9 bp moves a 2-year only about 0.17
points.

### id: ytm
Title: Yield to maturity (YTM)
Body: The single annual yield that makes all of a bond's future coupons and its face repayment worth today's price.
It counts the coupons and the gain or loss as the price moves to 100 at maturity. Treasuries quote it compounded
twice a year.
Example: A 5-year with a 2.375% coupon at 95.68 has a YTM of 3.32%. That is the coupon plus the climb from 95.68 to
100.

### id: current-yield
Title: Current yield
Body: Coupon ÷ price. It counts only the interest, not the gain or loss to 100 at maturity, so it can point you to
the wrong bond.
Example: The 6.25% coupon bond at 112.81 has a current yield of 5.54% but a YTM of only 3.44%.

### id: bid-ask
Title: Bid, ask and spread (bid/ask)
Body: The bid is the price a dealer pays to buy; the ask (or offer) is the price they sell at. The gap is the
bid/ask spread. Trading at the other side's price costs you about half of it.
Example: Treasuries in the final exam cost 1/128 of a point per trade: $78.13 on $1mm.

### id: mid
Title: Mid
Body: The price halfway between the bid and the ask: the fair price before anyone pays the spread.

## Credit

### id: credit-spread
Title: Credit spread
Body: The extra yield a corporate bond pays over a Treasury of the same maturity, in bp. It pays you for the risk
that the issuer *defaults*: it is not free money.
Example: 5y Treasury 4.14% + 140 bp = 5.54% for a BBB 5-year.

### id: default
Title: Default
Body: When a borrower fails to pay coupons or the face on time. Bondholders then usually get back only part of what
they are owed.

### id: loss-given-default
Title: Loss given default (LGD)
Body: The share of face you lose if the issuer defaults. The game uses 60% (so you recover 40%).
Example: $1mm of a defaulted bond with 60% LGD returns about $400,000.

### id: break-even-default-rate
Title: Break-even default rate
Body: The yearly default rate at which the expected default losses use up the whole credit spread: spread ÷ loss
given default. If defaults run above it, the extra yield didn't pay.
Example: 140 bp ÷ 60% ≈ 2.3% a year.

### id: rating
Title: Credit rating
Body: A grade for how likely an issuer is to default, from safest to riskiest: AAA, AA, A, BBB, then BB and below. A
"−" or "+" fine-tunes a grade, e.g. BBB− is one step (a notch) below BBB. Riskier ratings pay wider spreads.
Example: In Yield Hunter, spreads run AA 30–80 bp, A 60–130, BBB 100–220, BB 180–350.

### id: investment-grade
Title: Investment grade (IG) and high yield (HY)
Body: Investment grade is BBB− or better; high yield ("junk") is BB+ or worse. Many funds may hold only investment
grade, so crossing the line matters.

### id: downgrade
Title: Downgrade
Body: A rating agency lowers an issuer's rating. Its spread widens, so its bonds fall in price even if Treasuries
don't move.
Example: Northwind cut one notch to BBB−: its spread widens 20 bp, and $5mm of its bonds loses about $43,000.

### id: fallen-angel
Title: Fallen angel
Body: A bond downgraded from investment grade to high yield (e.g. BBB− to BB+). Funds that may hold only investment
grade must sell, so the spread jumps and trading gets costlier.
Example: Northwind cut to BB+: spread +65 bp, a loss of about $140,000 on $5mm.

### id: cs01
Title: CS01
Body: Dollars made or lost when a bond's *credit spread* moves 1 bp, holding Treasury yields still. A long corporate
bond loses when its spread widens. In the risk report it is shown with the same sign as DV01: positive for a long
bond.
Example: $5mm of Northwind's 5-year: CS01 ≈ $2,150 per bp, so +65 bp ≈ −$140,000.

### id: cdx
Title: CDX IG
Body: A credit index: insurance on a basket of 125 investment-grade companies. Buying protection gains when spreads
across the market widen. It does not protect against one company's own news.
Example: $5mm of protection gains about $2,250 per bp the index widens (the game uses 4.5 × notional × bp).

### id: single-name-limit
Title: Single-name limit
Body: The most you may hold of one issuer. In the final exam: $5mm of Northwind while it is investment grade, $2mm
once it is high yield.

## Rates risk

### id: duration
Title: Duration
Body: How sensitive a bond's price is to yields. *Modified duration* is roughly the % price change for a 1% (100 bp)
yield move. Longer bonds have higher duration.

### id: macaulay-duration
Title: Macaulay duration
Body: The average time, in years, until you receive a bond's payments, weighted by their value today. Modified
duration = Macaulay ÷ (1 + yield ÷ 2) for Treasuries.
Example: A 10-year par bond at 4.34%: Macaulay 8.22 years, modified 8.04.

### id: modified-duration
Title: Modified duration
Body: The % change in a bond's price for a 1% (100 bp) change in its yield, for small moves. Price falls when
yields rise.
Example: Modified duration 8.04: +100 bp ≈ −8.04%; +10 bp ≈ −0.80%.

### id: dv01
Title: DV01
Body: Dollars made when yields fall 1 bp (and lost when they rise 1 bp). It is positive for a long bond, and bigger
for longer bonds and bigger positions. Quoted per $1mm face or for the whole position.
Example: A 10-year's DV01 is about $800 per bp on $1mm, so +9 bp ≈ −$7,200. On $10mm it is about $8,000 per bp.

### id: dv01-by-bucket
Title: DV01 by maturity (buckets)
Body: Your total DV01 split by where it sits on the curve (2, 5, 10, 30 years). Two portfolios with the same total
DV01 can lose very different amounts when the curve doesn't move in parallel.

### id: convexity
Title: Convexity
Body: Price doesn't fall in a straight line as yields rise; the curve bends. For big moves, losses are smaller and
gains bigger than duration alone predicts. Measured in years²: % change ≈ −modified duration × Δy + ½ × convexity ×
Δy².
Example: A 30-year 4% par bond, +150 bp: duration alone says −26.1 points; the actual fall is −21.9.

### id: duration-estimate
Title: Duration estimate, duration + convexity, full reprice
Body: Three ways to estimate a loss. The duration estimate is a straight line. Adding convexity bends it.
Full reprice recomputes every bond's price at the new yields, which is the true answer.

### id: carry
Title: Carry
Body: What a position earns if nothing moves: for bonds, roughly its yield. Longer bonds usually carry more but have
more DV01.
Example: $10mm at a 2.47% average yield carries about $247,000 a year.

### id: roll-down
Title: Roll-down
Body: On an upward-sloping curve, a bond's yield drifts down as it gets shorter, so its price rises even if the
curve doesn't move. Curve Trader ignores it (and carry) so that only curve moves count.

### id: cash-bill
Title: Cash (3-month bill)
Body: A Treasury bill that matures in 3 months. Almost no DV01 (about $25 per bp on $1mm), but usually the lowest
yield.

### id: parallel-shift
Title: Parallel shift
Body: Every maturity's yield moves by the same number of bp.
Example: +50 bp parallel: 2-year, 5-year, 10-year and 30-year yields all rise 50 bp.

### id: stress-scenario
Title: Scenario and stress
Body: A scenario is a made-up market move used to test a portfolio. A stress is a deliberately severe one.
Example: Rate Shock's stress is +100 to +150 bp on every yield.

### id: yield-target
Title: Yield target
Body: The minimum average yield your Rate Shock portfolio must earn, so holding only cash can't pass.

### id: risk-limit
Title: Risk limit
Body: A cap set by the desk on how much risk you may run (e.g. DV01 ≤ $12,000 per bp) or lose. Breaching it means a
call to the manager's office.

### id: loss-limit
Title: Loss limit
Body: The most a portfolio may lose in a scenario (Rate Shock) or in a day (the final exam's *stop-loss*).

## Yield curve

### id: yield-curve
Title: Yield curve
Body: A chart of Treasury yields against maturity (3 months to 30 years). Usually it slopes up: longer loans pay
more.

### id: two-s-ten-s
Title: 2s10s
Body: The 10-year yield minus the 2-year yield, in bp. It measures how steep the curve is. Below zero, the curve is
*inverted*.
Example: 2-year 4.41%, 10-year 5.96%: 2s10s = +155 bp.

### id: inverted-curve
Title: Inverted curve
Body: Short-term yields above long-term ones (2s10s below zero). Often seen when the Fed has raised rates and
markets expect cuts (e.g. 2022–24).

### id: steepener
Title: Steepener
Body: A trade that makes money when 2s10s rises: long the 2-year and short the 10-year, sized *DV01-neutral*.
Example: With $10,000 per bp on each leg, 2s10s +32 bp earns about $320,000.

### id: flattener
Title: Flattener
Body: The opposite of a steepener: short the 2-year, long the 10-year, DV01-neutral. It makes money when 2s10s
falls.
Example: February to May 1994: 2y +171 bp, 10y +139 bp, so 2s10s fell 32 bp and the flattener earned $320,000.

### id: dv01-neutral
Title: DV01-neutral
Body: Two legs sized so each has the same DV01, one long and one short. If all yields move together you make about
nothing; only a change in the curve's shape pays.
Example: $10,000 per bp each way: about $52.8mm of 2-year against $13.4mm of 10-year.

### id: bear-bull-steepener
Title: Bear steepener (and other curve moves)
Body: "Bear" means yields rise (prices fall); "bull" means yields fall. A bear steepener lifts long yields more than
short ones, and a bear flattener lifts short yields more.
Example: Rate Shock's bear steepener (Feb–Mar 2021): 2-year +5 bp, 5-year +50, 10-year +65, 30-year +60.

### id: curve-flat
Title: DV01-flat is not curve-flat
Body: A book can have zero total DV01 and still lose if the curve twists, e.g. long the 5-year and short the
10-year loses when 5-year yields rise more than 10-year yields.

### id: fed
Title: The Fed and the policy rate
Body: The US central bank sets the short-term interest rate. The 2-year yield follows what markets expect it to do;
hikes tend to flatten the curve and cuts to steepen it.

## Options

### id: index
Title: TFX 500 index
Body: The game's fictional stock index, like a basket of 500 large companies. Its level is in index points.

### id: index-point
Title: Index point
Body: One unit of the index level. Each option or index unit is worth $100 per index point (the multiplier).
Example: The index rises from 5,015 to 5,040: +25 points, $2,500 per index unit.

### id: index-unit
Title: Index unit
Body: A position that tracks the index one-for-one, worth $100 per index point. It has delta 1 and no gamma, theta
or vega, so it is the tool for hedging delta.

### id: option
Title: Option
Body: A contract giving the buyer the right, not the duty, to buy (a *call*) or sell (a *put*) the index at a fixed
level (the *strike*) on a set date (the *expiry*). The buyer pays a *premium* for it.

### id: call
Title: Call option
Body: The right to buy the index at the strike. At expiry it pays index − strike if the index is above the strike,
otherwise 0.
Example: Strike 4,000, index 4,150 at expiry: pays 150 points ($15,000 per contract).

### id: put
Title: Put option
Body: The right to sell the index at the strike. At expiry it pays strike − index if the index is below the strike,
otherwise 0.
Example: Strike 4,000, index 3,850 at expiry: pays 150 points.

### id: strike
Title: Strike
Body: The fixed index level at which an option can be exercised.

### id: expiry
Title: Expiry
Body: The date an option ends. Options here are quoted in days to expiry (e.g. 30 days).

### id: european-option
Title: European option
Body: An option that can be exercised only at expiry, not before. Black-Scholes prices this kind; index options
are usually European.

### id: moneyness
Title: At, in and out of the money
Body: At the money (ATM): the strike is near the index. Out of the money (OTM): it would pay nothing if it expired
now (a call with strike above the index, a put below). In the money (ITM): it would pay something now.
Example: Index 4,804: a 4,805 call is ATM, a 4,565 put is OTM.

### id: contract-multiplier
Title: Contract and multiplier
Body: One option contract is on $100 per index point. Prices are in points per option; dollars = points × $100 ×
contracts.
Example: 10 contracts at 148.17 points cost $148,170.

### id: premium
Title: Premium (options)
Body: The price paid for an option, in index points. The buyer pays it up front; the seller keeps it.
Example: A 4,000 put at 173.54 points costs $17,354 per contract.

### id: payoff
Title: Payoff at expiry
Body: What an option position is worth at expiry, ignoring the premium paid or received.

### id: profit
Title: Profit (including premium)
Body: Payoff minus premium paid (or plus premium received, if short). The chart shifts down (or up) by the premium,
so it crosses zero at the *breakeven*, not at the strike.

### id: breakeven
Title: Breakeven (options)
Body: The index level at expiry where a position's profit is exactly zero. For one long call it is strike +
premium; for one long put, strike − premium.
Example: Short a 3,900 put for 137.94 points: breakeven 3,900 − 137.94 = 3,762.06.

### id: straddle
Title: Straddle
Body: A call and a put with the same strike. Long: you profit from a big move either way. Short: you profit if the
index stays near the strike.
Example: Short 4,200 straddle for 349.13 points: profit if the index ends between 3,850.9 and 4,549.1.

### id: strangle
Title: Strangle
Body: Like a straddle, but the put's strike is below the call's. Cheaper, and it needs a bigger move to profit.
Example: Long 3,800 put + 4,200 call for 185.89 points: breakevens 3,614.1 and 4,385.9.

### id: bull-call-spread
Title: Bull call spread
Body: Long a call and short a call with a higher strike. It gains if the index rises, but the gain is capped at the
strike gap.
Example: Long 3,900 call, short 4,000 call: pays 0 below 3,900, up to 100 points above 4,000.

### id: bear-put-spread
Title: Bear put spread
Body: Long a put and short a put with a lower strike. It gains if the index falls, capped at the strike gap.
Example: Long 4,000 put, short 3,900 put: pays up to 100 points below 3,900.

### id: volatility
Title: Volatility (vol)
Body: How much the index tends to move, as an annual % (one standard deviation). More vol makes options dearer,
because big moves become more likely.
Example: At 15% vol and an index of 5,000, a typical day's move is about 5,000 × 15% ÷ √365 ≈ 39 points.

### id: vol-point
Title: Vol point
Body: One percentage point of volatility: 18% → 19% is +1 vol point. Vega is quoted per vol point.

### id: implied-vol
Title: Implied vol
Body: The volatility that makes Black-Scholes give the option's market price: the market's price of future moves.

### id: realised-vol
Title: Realised vol
Body: How much the index actually moved over a period, as an annual %. A hedged short option makes money when
realised vol is below implied vol, and loses when it is above.
Example: Implied 15%, realised 14.2%: the hedged short option tends to make money.

### id: model-true-vol
Title: Model vol, model value, true value
Body: The model value is what Black-Scholes gives at your best guess of vol (model vol). The true value, at the
true vol, is hidden from you; informed customers know it.
Example: Model vol 28.0% gives 148.17 points; the true vol was 29.6%, so the true value was 156.93.

### id: skew
Title: Skew
Body: Implied vol differs by strike: lower strikes (puts) have higher vol, because investors pay up for crash
protection.
Example: ATM vol 28%; a 90% strike put 34.3%; a 105% strike call 25.1%.

### id: black-scholes
Title: Black-Scholes
Body: The standard formula for a European option's value. It uses spot, strike, time to expiry, interest rate,
dividend yield and volatility. It assumes the index moves randomly with constant vol.
Example: Spot 4,804, strike 4,805, 28 days, rate 2.18%, dividend yield 1.98%, vol 28%: call worth 148.17 points.

### id: rate-dividend
Title: Interest rate and dividend yield
Body: The two smaller inputs to *Black-Scholes*. A higher interest rate makes calls a little dearer and puts a
little cheaper. A higher dividend yield (the index's yearly dividends as a % of its level) does the opposite,
because the index drops by each dividend it pays.
Example: Rate 2.18%, dividend yield 1.98%: they almost cancel, so a 4,805 call and a 4,805 put on a 4,804 index are
worth about the same (148.17 vs 148.44 points).

### id: market-making
Title: Market making
Body: Quoting a price to buy (bid) and a price to sell (ask) at the same time, and earning the gap from customers
who trade with you.

### id: half-spread
Title: Half-spread
Body: Half the gap between your bid and ask: how far each side is from the middle. Wider is safer per trade, but
fewer customers trade.
Example: Bid 143.40, ask 152.90: half-spread 4.75 points.

### id: tick
Title: Tick
Body: The smallest price step allowed. Option quotes here move in 0.05-point ticks.

### id: uncertainty
Title: Uncertainty (±1 s.d.)
Body: How far your model value could be from the true value: about two times in three, the truth is within this
amount. Shown in points and in vol points.
Example: ±1.5 vol points ≈ ±7.94 points on a 28-day ATM call.

### id: standard-deviation
Title: Standard deviation (s.d.)
Body: A typical size of a random move. About 68% of outcomes fall within ±1 s.d. and 95% within ±2 s.d.

### id: informed-flow
Title: Informed and uninformed customers
Body: Uninformed customers trade for their own reasons and trade more often when your spread is tight. Informed
customers know the true value and trade only when your quote is wrong in their favour.

### id: adverse-selection
Title: Adverse selection
Body: The customers most eager to trade with you are often the ones who know more. Quote too tight and informed
flow picks you off.
Example: True value 156.93, your ask 152.90: an informed customer buys and you lose about 4.03 points × 10 × $100
≈ $4,030.

### id: edge
Title: Edge
Body: How much better your trade price was than the true value, in points per option. Positive edge is profit.
Example: A customer sells to you at your bid of 90.30 and the true value is 107.35: edge +17.05 points, × 10 contracts × $100 ≈ $17,050.

## Greeks and hedging

### id: greeks
Title: The Greeks
Body: Numbers that say how an option's value changes when one thing changes. *Delta*: the index. *Gamma*: how delta
itself changes. *Theta*: time passing. *Vega*: implied vol.

### id: delta
Title: Delta
Body: How many index units your position acts like: the P&L for a 1-point index move, in units of $100. A call's
delta is between 0 and 1 per option; a put's is between −1 and 0.
Example: 20 short calls with delta 0.51 each = −10.2 units; buying 10 index units brings you near zero.

### id: gamma
Title: Gamma
Body: How much delta changes when the index moves 1 point, in index units per point. Short options have negative
gamma: delta moves against you on big moves.
Example: Book gamma −0.037: the index +100 points changes delta by −3.7 units.

### id: theta
Title: Theta
Body: Dollars made or lost per calendar day as time passes, all else equal. Long options lose it; short options earn
it.
Example: 20 short 30-day calls earn about $3,200 a day.

### id: vega
Title: Vega
Body: Dollars made per 1 vol point rise in implied vol. Long options have positive vega; short options negative.
Example: 20 short calls: vega −$11,450, so implied vol +2 points ≈ −$22,900.

### id: target-band
Title: Target and band
Body: In Greek Gym, the desk wants each Greek near a target, and anywhere within ± the band is fine.
Example: Vega target +$8,000, band ±$3,000: anything from $5,000 to $11,000 passes.

### id: delta-hedging
Title: Delta hedging
Body: Trading index units so your total delta is near zero, so small index moves barely change your P&L. As the
index moves, delta changes (gamma), so the hedge must be redone.
Example: Short 10 puts with delta −0.47: your delta is +4.7, so sell 5 index units.

### id: break-even-move
Title: Break-even move
Body: The daily index move at which a hedged short option's gamma loss equals the theta it earns: √(2 × theta ÷
gamma). Moves bigger than this lose money; smaller ones make money. Near the money it is about one day's typical
move.
Example: 10-day put, index 4,804, 15% vol: about 36 points a day.

### id: gamma-vs-theta
Title: Gamma vs theta
Body: A short option earns theta every day but loses ½ × gamma × move² when the index moves. Which wins depends on
whether the moves are bigger or smaller than the break-even move.

### id: pnl-attribution
Title: P&L attribution
Body: Splitting P&L into its causes: delta (index direction), gamma (size of moves), theta (time), vega (implied
vol), trading costs, and a residual for everything the simple formulas miss.

### id: residual
Title: Residual (other)
Body: The part of P&L that the Greek formulas don't explain, because the Greeks themselves change during big
moves. It is usually small.

### id: trading-cost
Title: Trading cost
Body: What you pay the bid/ask on each trade. In Hedge or Die each index unit traded costs 0.5 points ($50).

### id: benchmark
Title: Benchmark (hedging)
Body: A simple strategy to compare against: delta-hedge once at the start of each day and hold, on the same
market path.

### id: cost-budget
Title: Cost budget
Body: The most you may spend on trading costs: 1.5 × what the daily benchmark spends on the same path.
Example: The benchmark pays $400, so your budget is $600.

## Final exam

### id: book
Title: Book
Body: All the positions a trader or desk holds together.

### id: risk-report
Title: Risk report
Body: The desk's summary of P&L and risk numbers (DV01, CS01, delta, vega, theta, stress loss) against their
limits.

### id: stress-loss
Title: Stress loss (worst case)
Body: The biggest loss your book would take across a set of standard scenarios, repriced in full. Before a
scheduled number, the scenarios are its possible outcomes. Otherwise they are rates up, rates down, risk-off and
risk-on.
Example: Worst case −$223,405 (Hot CPI) against $350,199 of headroom.

### id: headroom
Title: Headroom to the stop
Body: How much more you can lose today before the stop-loss: $350,000 plus today's P&L.
Example: Down $110,000 on the day: headroom $240,000.

### id: stop-loss
Title: Stop-loss (daily loss limit)
Body: If the day's loss passes $350,000, the book is closed out (flattened) at bid/ask, and later decisions no
longer score.

### id: limit-breach
Title: Limit breach
Body: A risk number outside its limit. A desk must fix it at the first chance; the exam grades down any decision
that leaves one in place, unless nothing could fix it.

### id: flatten
Title: Flatten
Body: Close every position, so the book has no risk left (and pays bid/ask to do it).

### id: scheduled-event
Title: Scheduled vs unscheduled events
Body: Scheduled events (data releases, the Fed) come at known times, so you decide before the number. Unscheduled
headlines hit first, and you respond after the market has moved.

### id: consensus
Title: Consensus
Body: What economists expect a data release to show. Markets move on the surprise: the gap between the number and
the consensus.
Example: CPI consensus +0.3% m/m; a hot print is higher than that.

### id: cpi
Title: CPI
Body: The Consumer Price Index: the monthly US inflation number. "m/m" means the change from last month. A hot
(higher) print pushes yields up, most at the front end.

### id: payrolls
Title: Payrolls (jobs report)
Body: The monthly count of US jobs added, released on a Friday at 08:30 New York time with the unemployment rate. A
strong report pushes yields up.

### id: fomc
Title: FOMC
Body: The Fed's rate-setting committee. Its decision comes at 14:00 New York time; a "hold" keeps rates unchanged.

### id: hawkish-dovish
Title: Hawkish and dovish
Body: Hawkish: leaning toward higher rates to fight inflation (yields up). Dovish: leaning toward lower rates (yields
down).

### id: front-end
Title: Front end and long end
Body: The front end is short maturities (2-year and under); the long end is 10 to 30 years.

### id: off-the-run
Title: Off-the-run Treasury
Body: An older Treasury issue, not the newest one at its maturity. It trades a little less easily, which is why a
client pays a dealer to take it.

### id: client-edge
Title: Client edge
Body: What a dealer earns by trading with a client at a better price than mid.
Example: Buying $10mm at 1/32 under mid earns $10mm × (1/32) ÷ 100 = $3,125.

### id: flight-to-quality
Title: Flight to quality, risk-off and risk-on
Body: Risk-off (or flight to quality): investors sell stocks and buy Treasuries, so yields and the index fall,
vol rises and credit spreads widen. Risk-on is the opposite.

### id: short-squeeze
Title: Short squeeze
Body: A sharp rally as traders who were short rush to buy back.

### id: decision-grade
Title: Best, OK, poor
Body: Each exam decision is graded on the information you had when you made it. The grade weighs costs paid, limits
left breached and the stress loss against your headroom, never what the market did next.
