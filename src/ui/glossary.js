/**
 * The glossary: every term a player meets, by term id. Plain text only (rendered with textContent).
 * Each entry: { title, body: string[] (paragraphs), example?: string[] (a worked example) }.
 * Used by the "?" term buttons (termHelp.js) and the Glossary screen.
 *
 * Transcribed exactly from docs/spec/glossary.md (the source of truth; ids never change). The spec's italic
 * links to other terms are plain text here.
 */

const ENTRIES = {
  bond: {
    title: 'Bond',
    body: [
      'A loan you can buy and sell. The borrower (the issuer) pays you fixed interest, the coupon, and '
        + 'repays the face amount at maturity.',
    ],
    example: [
      'A 10-year Treasury with a 4% coupon pays $40,000 a year (in two $20,000 halves) on $1mm face and '
        + 'repays $1mm in 10 years.',
    ],
  },
  treasury: {
    title: 'Treasury',
    body: [
      'A bond issued by the US government. Treated as free of default risk, so other bonds are priced as a '
        + 'Treasury yield plus a credit spread.',
    ],
  },
  'corporate-bond': {
    title: 'Corporate bond',
    body: [
      'A bond issued by a company. It yields more than a Treasury of the same maturity because the company '
        + 'could default; the extra is the credit spread.',
    ],
    example: [
      'Northwind Industrial\'s 5-year bond yields the 5-year Treasury\'s 4.17% plus a 150 bp spread = 5.67%.',
    ],
  },
  face: {
    title: 'Face (face value)',
    body: [
      'The amount a bond repays at maturity, and the size of a position. Coupons and prices are worked out '
        + 'from it. "$1mm face" means the bond repays $1 million.',
    ],
    example: [
      'Long $10mm face of a 10-year means you own bonds that repay $10 million in 10 years.',
    ],
  },
  mm: {
    title: '$mm',
    body: [
      'Trader shorthand for millions of dollars. $1mm = $1,000,000; $5mm = $5,000,000.',
    ],
  },
  maturity: {
    title: 'Maturity',
    body: [
      'The date a bond repays its face. Also used for the time left until then: a "2-year" or "30-year" '
        + 'bond. Traders write it short: 2y, 10y, 30y.',
    ],
  },
  coupon: {
    title: 'Coupon',
    body: [
      'The fixed interest a bond pays each year, as a % of face. Treasuries pay it in two halves, every six '
        + 'months.',
    ],
    example: [
      'A 2.875% coupon on $1mm face pays $28,750 a year: $14,375 every six months.',
    ],
  },
  'price-per-100': {
    title: 'Price per 100 face',
    body: [
      'Bond prices are quoted as what you pay for every $100 of face. Dollars = price ÷ 100 × face.',
    ],
    example: [
      'A price of 98.33 on $1mm face costs $983,300.',
    ],
  },
  par: {
    title: 'Par',
    body: [
      'A price of exactly 100, i.e. the face value. A bond trades at par when its yield equals its coupon.',
    ],
    example: [
      'Rate Shock\'s Treasuries are issued at par: a 10-year with a 4.34% coupon, priced at 100, yields '
        + '4.34%.',
    ],
  },
  'discount-premium': {
    title: 'Discount and premium (bonds)',
    body: [
      'A bond priced below 100 trades at a discount: its yield is above its coupon, because you also gain '
        + 'the climb back to 100. A bond priced above 100 trades at a premium: its yield is below its coupon.',
    ],
    example: [
      'A 5-year with a 1.625% coupon at 91.38 yields 3.52%. A 5-year with a 6.25% coupon at 112.81 yields '
        + 'only 3.44%.',
    ],
  },
  point: {
    title: 'Point (bond price)',
    body: [
      'One unit of a bond price, i.e. 1% of face. On $1mm face, one point is $10,000.',
    ],
    example: [
      'A price move from 99.10 to 98.33 is −0.77 points: −$7,700 on $1mm.',
    ],
  },
  'thirty-seconds': {
    title: '32nds (Treasury quotes)',
    body: [
      'Treasury prices are quoted in 32nds of a point. The number after the dash is 32nds, and a "+" adds '
        + 'half a 32nd. One 32nd on $1mm face is $312.50.',
    ],
    example: [
      '99-03 = 99 + 3/32 = 99.09375. 98-10+ = 98 + 10.5/32 = 98.328125.',
    ],
  },
  'basis-point': {
    title: 'Basis point (bp)',
    body: [
      'One hundredth of a percent: 1 bp = 0.01%. Yields, spreads and yield moves are quoted in bp.',
    ],
    example: [
      'A yield rising from 2.98% to 3.07% has moved +9 bp.',
    ],
  },
  'long-short': {
    title: 'Long and short',
    body: [
      'Long means you own something and gain if its price rises. Short means you have sold it (or owe it) '
        + 'and gain if its price falls.',
    ],
    example: [
      'Long a Treasury: you gain when yields fall. Short 20 calls: you gain if they lose value.',
    ],
  },
  pnl: {
    title: 'P&L',
    body: [
      'Profit and loss: how much money a position or book has made (+) or lost (−) since a starting point, '
        + 'such as the open.',
    ],
  },
  yield: {
    title: 'Yield',
    body: [
      'The annual return a bond pays if bought at today\'s price, as a %. Price and yield move in opposite '
        + 'directions: when yields rise, prices fall. In this game, "yield" on a bond means its yield to '
        + 'maturity.',
    ],
  },
  'price-yield': {
    title: 'Price vs yield',
    body: [
      'A bond\'s payments are fixed. If new bonds offer a higher yield, yours is worth less, so its price '
        + 'falls; if yields fall, its price rises. Longer bonds move more for the same bp change.',
    ],
    example: [
      '+9 bp on a 10-year moves the price from 99.10 to 98.33. The same +9 bp moves a 2-year only about '
        + '0.17 points.',
    ],
  },
  ytm: {
    title: 'Yield to maturity (YTM)',
    body: [
      'The single annual yield that makes all of a bond\'s future coupons and its face repayment worth '
        + 'today\'s price. It counts the coupons and the gain or loss as the price moves to 100 at maturity. '
        + 'Treasuries quote it compounded twice a year.',
    ],
    example: [
      'A 5-year with a 2.375% coupon at 95.68 has a YTM of 3.32%. That is the coupon plus the climb from '
        + '95.68 to 100.',
    ],
  },
  'current-yield': {
    title: 'Current yield',
    body: [
      'Coupon ÷ price. It counts only the interest, not the gain or loss to 100 at maturity, so it can '
        + 'point you to the wrong bond.',
    ],
    example: [
      'The 6.25% coupon bond at 112.81 has a current yield of 5.54% but a YTM of only 3.44%.',
    ],
  },
  'bid-ask': {
    title: 'Bid, ask and spread (bid/ask)',
    body: [
      'The bid is the price a dealer pays to buy; the ask (or offer) is the price they sell at. The gap is '
        + 'the bid/ask spread. Trading at the other side\'s price costs you about half of it.',
    ],
    example: [
      'Treasuries in the final exam cost 1/128 of a point per trade: $78.13 on $1mm.',
    ],
  },
  mid: {
    title: 'Mid',
    body: [
      'The price halfway between the bid and the ask: the fair price before anyone pays the spread.',
    ],
  },
  'credit-spread': {
    title: 'Credit spread',
    body: [
      'The extra yield a corporate bond pays over a Treasury of the same maturity, in bp. It pays you for '
        + 'the risk that the issuer defaults: it is not free money.',
    ],
    example: [
      '5y Treasury 4.14% + 140 bp = 5.54% for a BBB 5-year.',
    ],
  },
  default: {
    title: 'Default',
    body: [
      'When a borrower fails to pay coupons or the face on time. Bondholders then usually get back only '
        + 'part of what they are owed.',
    ],
  },
  'loss-given-default': {
    title: 'Loss given default (LGD)',
    body: [
      'The share of face you lose if the issuer defaults. The game uses 60% (so you recover 40%).',
    ],
    example: [
      '$1mm of a defaulted bond with 60% LGD returns about $400,000.',
    ],
  },
  'break-even-default-rate': {
    title: 'Break-even default rate',
    body: [
      'The yearly default rate at which the expected default losses use up the whole credit spread: spread '
        + '÷ loss given default. If defaults run above it, the extra yield didn\'t pay.',
    ],
    example: [
      '140 bp ÷ 60% ≈ 2.3% a year.',
    ],
  },
  rating: {
    title: 'Credit rating',
    body: [
      'A grade for how likely an issuer is to default, from safest to riskiest: AAA, AA, A, BBB, then BB '
        + 'and below. A "−" or "+" fine-tunes a grade, e.g. BBB− is one step (a notch) below BBB. Riskier '
        + 'ratings pay wider spreads.',
    ],
    example: [
      'In Yield Hunter, spreads run AA 30–80 bp, A 60–130, BBB 100–220, BB 180–350.',
    ],
  },
  'investment-grade': {
    title: 'Investment grade (IG) and high yield (HY)',
    body: [
      'Investment grade is BBB− or better; high yield ("junk") is BB+ or worse. Many funds may hold only '
        + 'investment grade, so crossing the line matters.',
    ],
  },
  downgrade: {
    title: 'Downgrade',
    body: [
      'A rating agency lowers an issuer\'s rating. Its spread widens, so its bonds fall in price even if '
        + 'Treasuries don\'t move.',
    ],
    example: [
      'Northwind cut one notch to BBB−: its spread widens 20 bp, and $5mm of its bonds loses about $43,000.',
    ],
  },
  'fallen-angel': {
    title: 'Fallen angel',
    body: [
      'A bond downgraded from investment grade to high yield (e.g. BBB− to BB+). Funds that may hold only '
        + 'investment grade must sell, so the spread jumps and trading gets costlier.',
    ],
    example: [
      'Northwind cut to BB+: spread +65 bp, a loss of about $140,000 on $5mm.',
    ],
  },
  cs01: {
    title: 'CS01',
    body: [
      'Dollars made or lost when a bond\'s credit spread moves 1 bp, holding Treasury yields still. A long '
        + 'corporate bond loses when its spread widens. In the risk report it is shown with the same sign as '
        + 'DV01: positive for a long bond.',
    ],
    example: [
      '$5mm of Northwind\'s 5-year: CS01 ≈ $2,150 per bp, so +65 bp ≈ −$140,000.',
    ],
  },
  cdx: {
    title: 'CDX IG',
    body: [
      'A credit index: insurance on a basket of 125 investment-grade companies. Buying protection gains '
        + 'when spreads across the market widen. It does not protect against one company\'s own news.',
    ],
    example: [
      '$5mm of protection gains about $2,250 per bp the index widens (the game uses 4.5 × notional × bp).',
    ],
  },
  'single-name-limit': {
    title: 'Single-name limit',
    body: [
      'The most you may hold of one issuer. In the final exam: $5mm of Northwind while it is investment '
        + 'grade, $2mm once it is high yield.',
    ],
  },
  duration: {
    title: 'Duration',
    body: [
      'How sensitive a bond\'s price is to yields. Modified duration is roughly the % price change for a 1% '
        + '(100 bp) yield move. Longer bonds have higher duration.',
    ],
  },
  'macaulay-duration': {
    title: 'Macaulay duration',
    body: [
      'The average time, in years, until you receive a bond\'s payments, weighted by their value today. '
        + 'Modified duration = Macaulay ÷ (1 + yield ÷ 2) for Treasuries.',
    ],
    example: [
      'A 10-year par bond at 4.34%: Macaulay 8.22 years, modified 8.04.',
    ],
  },
  'modified-duration': {
    title: 'Modified duration',
    body: [
      'The % change in a bond\'s price for a 1% (100 bp) change in its yield, for small moves. Price falls '
        + 'when yields rise.',
    ],
    example: [
      'Modified duration 8.04: +100 bp ≈ −8.04%; +10 bp ≈ −0.80%.',
    ],
  },
  dv01: {
    title: 'DV01',
    body: [
      'Dollars made when yields fall 1 bp (and lost when they rise 1 bp). It is positive for a long bond, '
        + 'and bigger for longer bonds and bigger positions. Quoted per $1mm face or for the whole position.',
    ],
    example: [
      'A 10-year\'s DV01 is about $800 per bp on $1mm, so +9 bp ≈ −$7,200. On $10mm it is about $8,000 per '
        + 'bp.',
    ],
  },
  'dv01-by-bucket': {
    title: 'DV01 by maturity (buckets)',
    body: [
      'Your total DV01 split by where it sits on the curve (2, 5, 10, 30 years). Two portfolios with the '
        + 'same total DV01 can lose very different amounts when the curve doesn\'t move in parallel.',
    ],
  },
  convexity: {
    title: 'Convexity',
    body: [
      'Price doesn\'t fall in a straight line as yields rise; the curve bends. For big moves, losses are '
        + 'smaller and gains bigger than duration alone predicts. Measured in years²: % change ≈ −modified '
        + 'duration × Δy + ½ × convexity × Δy².',
    ],
    example: [
      'A 30-year 4% par bond, +150 bp: duration alone says −26.1 points; the actual fall is −21.9.',
    ],
  },
  'duration-estimate': {
    title: 'Duration estimate, duration + convexity, full reprice',
    body: [
      'Three ways to estimate a loss. The duration estimate is a straight line. Adding convexity bends it. '
        + 'Full reprice recomputes every bond\'s price at the new yields, which is the true answer.',
    ],
  },
  carry: {
    title: 'Carry',
    body: [
      'What a position earns if nothing moves: for bonds, roughly its yield. Longer bonds usually carry '
        + 'more but have more DV01.',
    ],
    example: [
      '$10mm at a 2.47% average yield carries about $247,000 a year.',
    ],
  },
  'roll-down': {
    title: 'Roll-down',
    body: [
      'On an upward-sloping curve, a bond\'s yield drifts down as it gets shorter, so its price rises even '
        + 'if the curve doesn\'t move. Curve Trader ignores it (and carry) so that only curve moves count.',
    ],
  },
  'cash-bill': {
    title: 'Cash (3-month bill)',
    body: [
      'A Treasury bill that matures in 3 months. Almost no DV01 (about $25 per bp on $1mm), but usually the '
        + 'lowest yield.',
    ],
  },
  'parallel-shift': {
    title: 'Parallel shift',
    body: [
      'Every maturity\'s yield moves by the same number of bp.',
    ],
    example: [
      '+50 bp parallel: 2-year, 5-year, 10-year and 30-year yields all rise 50 bp.',
    ],
  },
  'stress-scenario': {
    title: 'Scenario and stress',
    body: [
      'A scenario is a made-up market move used to test a portfolio. A stress is a deliberately severe one.',
    ],
    example: [
      'Rate Shock\'s stress is +100 to +150 bp on every yield.',
    ],
  },
  'yield-target': {
    title: 'Yield target',
    body: [
      'The minimum average yield your Rate Shock portfolio must earn, so holding only cash can\'t pass.',
    ],
  },
  'risk-limit': {
    title: 'Risk limit',
    body: [
      'A cap set by the desk on how much risk you may run (e.g. DV01 ≤ $12,000 per bp) or lose. Breaching '
        + 'it means a call to the manager\'s office.',
    ],
  },
  'loss-limit': {
    title: 'Loss limit',
    body: [
      'The most a portfolio may lose in a scenario (Rate Shock) or in a day (the final exam\'s stop-loss).',
    ],
  },
  'yield-curve': {
    title: 'Yield curve',
    body: [
      'A chart of Treasury yields against maturity (3 months to 30 years). Usually it slopes up: longer '
        + 'loans pay more.',
    ],
  },
  'two-s-ten-s': {
    title: '2s10s',
    body: [
      'The 10-year yield minus the 2-year yield, in bp. It measures how steep the curve is. Below zero, the '
        + 'curve is inverted.',
    ],
    example: [
      '2-year 4.41%, 10-year 5.96%: 2s10s = +155 bp.',
    ],
  },
  'inverted-curve': {
    title: 'Inverted curve',
    body: [
      'Short-term yields above long-term ones (2s10s below zero). Often seen when the Fed has raised rates '
        + 'and markets expect cuts (e.g. 2022–24).',
    ],
  },
  steepener: {
    title: 'Steepener',
    body: [
      'A trade that makes money when 2s10s rises: long the 2-year and short the 10-year, sized '
        + 'DV01-neutral.',
    ],
    example: [
      'With $10,000 per bp on each leg, 2s10s +32 bp earns about $320,000.',
    ],
  },
  flattener: {
    title: 'Flattener',
    body: [
      'The opposite of a steepener: short the 2-year, long the 10-year, DV01-neutral. It makes money when '
        + '2s10s falls.',
    ],
    example: [
      'February to May 1994: 2y +171 bp, 10y +139 bp, so 2s10s fell 32 bp and the flattener earned '
        + '$320,000.',
    ],
  },
  'dv01-neutral': {
    title: 'DV01-neutral',
    body: [
      'Two legs sized so each has the same DV01, one long and one short. If all yields move together you '
        + 'make about nothing; only a change in the curve\'s shape pays.',
    ],
    example: [
      '$10,000 per bp each way: about $52.8mm of 2-year against $13.4mm of 10-year.',
    ],
  },
  'bear-bull-steepener': {
    title: 'Bear steepener (and other curve moves)',
    body: [
      '"Bear" means yields rise (prices fall); "bull" means yields fall. A bear steepener lifts long yields '
        + 'more than short ones, and a bear flattener lifts short yields more.',
    ],
    example: [
      'Rate Shock\'s bear steepener (Feb–Mar 2021): 2-year +5 bp, 5-year +50, 10-year +65, 30-year +60.',
    ],
  },
  'curve-flat': {
    title: 'DV01-flat is not curve-flat',
    body: [
      'A book can have zero total DV01 and still lose if the curve twists, e.g. long the 5-year and short '
        + 'the 10-year loses when 5-year yields rise more than 10-year yields.',
    ],
  },
  fed: {
    title: 'The Fed and the policy rate',
    body: [
      'The US central bank sets the short-term interest rate. The 2-year yield follows what markets expect '
        + 'it to do; hikes tend to flatten the curve and cuts to steepen it.',
    ],
  },
  index: {
    title: 'TFX 500 index',
    body: [
      'The game\'s fictional stock index, like a basket of 500 large companies. Its level is in index '
        + 'points.',
    ],
  },
  'index-point': {
    title: 'Index point',
    body: [
      'One unit of the index level. Each option or index unit is worth $100 per index point (the '
        + 'multiplier).',
    ],
    example: [
      'The index rises from 5,015 to 5,040: +25 points, $2,500 per index unit.',
    ],
  },
  'index-unit': {
    title: 'Index unit',
    body: [
      'A position that tracks the index one-for-one, worth $100 per index point. It has delta 1 and no '
        + 'gamma, theta or vega, so it is the tool for hedging delta.',
    ],
  },
  option: {
    title: 'Option',
    body: [
      'A contract giving the buyer the right, not the duty, to buy (a call) or sell (a put) the index at a '
        + 'fixed level (the strike) on a set date (the expiry). The buyer pays a premium for it.',
    ],
  },
  call: {
    title: 'Call option',
    body: [
      'The right to buy the index at the strike. At expiry it pays index − strike if the index is above the '
        + 'strike, otherwise 0.',
    ],
    example: [
      'Strike 4,000, index 4,150 at expiry: pays 150 points ($15,000 per contract).',
    ],
  },
  put: {
    title: 'Put option',
    body: [
      'The right to sell the index at the strike. At expiry it pays strike − index if the index is below '
        + 'the strike, otherwise 0.',
    ],
    example: [
      'Strike 4,000, index 3,850 at expiry: pays 150 points.',
    ],
  },
  strike: {
    title: 'Strike',
    body: [
      'The fixed index level at which an option can be exercised.',
    ],
  },
  expiry: {
    title: 'Expiry',
    body: [
      'The date an option ends. Options here are quoted in days to expiry (e.g. 30 days).',
    ],
  },
  'european-option': {
    title: 'European option',
    body: [
      'An option that can be exercised only at expiry, not before. Black-Scholes prices this kind; index '
        + 'options are usually European.',
    ],
  },
  moneyness: {
    title: 'At, in and out of the money',
    body: [
      'At the money (ATM): the strike is near the index. Out of the money (OTM): it would pay nothing if it '
        + 'expired now (a call with strike above the index, a put below). In the money (ITM): it would pay '
        + 'something now.',
    ],
    example: [
      'Index 4,804: a 4,805 call is ATM, a 4,565 put is OTM.',
    ],
  },
  'contract-multiplier': {
    title: 'Contract and multiplier',
    body: [
      'One option contract is on $100 per index point. Prices are in points per option; dollars = points × '
        + '$100 × contracts.',
    ],
    example: [
      '10 contracts at 148.17 points cost $148,170.',
    ],
  },
  premium: {
    title: 'Premium (options)',
    body: [
      'The price paid for an option, in index points. The buyer pays it up front; the seller keeps it.',
    ],
    example: [
      'A 4,000 put at 173.54 points costs $17,354 per contract.',
    ],
  },
  payoff: {
    title: 'Payoff at expiry',
    body: [
      'What an option position is worth at expiry, ignoring the premium paid or received.',
    ],
  },
  profit: {
    title: 'Profit (including premium)',
    body: [
      'Payoff minus premium paid (or plus premium received, if short). The chart shifts down (or up) by the '
        + 'premium, so it crosses zero at the breakeven, not at the strike.',
    ],
  },
  breakeven: {
    title: 'Breakeven (options)',
    body: [
      'The index level at expiry where a position\'s profit is exactly zero. For one long call it is strike '
        + '+ premium; for one long put, strike − premium.',
    ],
    example: [
      'Short a 3,900 put for 137.94 points: breakeven 3,900 − 137.94 = 3,762.06.',
    ],
  },
  straddle: {
    title: 'Straddle',
    body: [
      'A call and a put with the same strike. Long: you profit from a big move either way. Short: you '
        + 'profit if the index stays near the strike.',
    ],
    example: [
      'Short 4,200 straddle for 349.13 points: profit if the index ends between 3,850.9 and 4,549.1.',
    ],
  },
  strangle: {
    title: 'Strangle',
    body: [
      'Like a straddle, but the put\'s strike is below the call\'s. Cheaper, and it needs a bigger move to '
        + 'profit.',
    ],
    example: [
      'Long 3,800 put + 4,200 call for 185.89 points: breakevens 3,614.1 and 4,385.9.',
    ],
  },
  'bull-call-spread': {
    title: 'Bull call spread',
    body: [
      'Long a call and short a call with a higher strike. It gains if the index rises, but the gain is '
        + 'capped at the strike gap.',
    ],
    example: [
      'Long 3,900 call, short 4,000 call: pays 0 below 3,900, up to 100 points above 4,000.',
    ],
  },
  'bear-put-spread': {
    title: 'Bear put spread',
    body: [
      'Long a put and short a put with a lower strike. It gains if the index falls, capped at the strike '
        + 'gap.',
    ],
    example: [
      'Long 4,000 put, short 3,900 put: pays up to 100 points below 3,900.',
    ],
  },
  volatility: {
    title: 'Volatility (vol)',
    body: [
      'How much the index tends to move, as an annual % (one standard deviation). More vol makes options '
        + 'dearer, because big moves become more likely.',
    ],
    example: [
      'At 15% vol and an index of 5,000, a typical day\'s move is about 5,000 × 15% ÷ √365 ≈ 39 points.',
    ],
  },
  'vol-point': {
    title: 'Vol point',
    body: [
      'One percentage point of volatility: 18% → 19% is +1 vol point. Vega is quoted per vol point.',
    ],
  },
  'implied-vol': {
    title: 'Implied vol',
    body: [
      'The volatility that makes Black-Scholes give the option\'s market price: the market\'s price of future '
        + 'moves.',
    ],
  },
  'realised-vol': {
    title: 'Realised vol',
    body: [
      'How much the index actually moved over a period, as an annual %. A hedged short option makes money '
        + 'when realised vol is below implied vol, and loses when it is above.',
    ],
    example: [
      'Implied 15%, realised 14.2%: the hedged short option tends to make money.',
    ],
  },
  'model-true-vol': {
    title: 'Model vol, model value, true value',
    body: [
      'The model value is what Black-Scholes gives at your best guess of vol (model vol). The true value, '
        + 'at the true vol, is hidden from you; informed customers know it.',
    ],
    example: [
      'Model vol 28.0% gives 148.17 points; the true vol was 29.6%, so the true value was 156.93.',
    ],
  },
  skew: {
    title: 'Skew',
    body: [
      'Implied vol differs by strike: lower strikes (puts) have higher vol, because investors pay up for '
        + 'crash protection.',
    ],
    example: [
      'ATM vol 28%; a 90% strike put 34.3%; a 105% strike call 25.1%.',
    ],
  },
  'black-scholes': {
    title: 'Black-Scholes',
    body: [
      'The standard formula for a European option\'s value. It uses spot, strike, time to expiry, interest '
        + 'rate, dividend yield and volatility. It assumes the index moves randomly with constant vol.',
    ],
    example: [
      'Spot 4,804, strike 4,805, 28 days, rate 2.18%, dividend yield 1.98%, vol 28%: call worth 148.17 '
        + 'points.',
    ],
  },
  'rate-dividend': {
    title: 'Interest rate and dividend yield',
    body: [
      'The two smaller inputs to Black-Scholes. A higher interest rate makes calls a little dearer and puts '
        + 'a little cheaper. A higher dividend yield (the index\'s yearly dividends as a % of its level) does '
        + 'the opposite, because the index drops by each dividend it pays.',
    ],
    example: [
      'Rate 2.18%, dividend yield 1.98%: they almost cancel, so a 4,805 call and a 4,805 put on a 4,804 '
        + 'index are worth about the same (148.17 vs 148.44 points).',
    ],
  },
  'market-making': {
    title: 'Market making',
    body: [
      'Quoting a price to buy (bid) and a price to sell (ask) at the same time, and earning the gap from '
        + 'customers who trade with you.',
    ],
  },
  'half-spread': {
    title: 'Half-spread',
    body: [
      'Half the gap between your bid and ask: how far each side is from the middle. Wider is safer per '
        + 'trade, but fewer customers trade.',
    ],
    example: [
      'Bid 143.40, ask 152.90: half-spread 4.75 points.',
    ],
  },
  tick: {
    title: 'Tick',
    body: [
      'The smallest price step allowed. Option quotes here move in 0.05-point ticks.',
    ],
  },
  uncertainty: {
    title: 'Uncertainty (±1 s.d.)',
    body: [
      'How far your model value could be from the true value: about two times in three, the truth is within '
        + 'this amount. Shown in points and in vol points.',
    ],
    example: [
      '±1.5 vol points ≈ ±7.94 points on a 28-day ATM call.',
    ],
  },
  'standard-deviation': {
    title: 'Standard deviation (s.d.)',
    body: [
      'A typical size of a random move. About 68% of outcomes fall within ±1 s.d. and 95% within ±2 s.d.',
    ],
  },
  'informed-flow': {
    title: 'Informed and uninformed customers',
    body: [
      'Uninformed customers trade for their own reasons and trade more often when your spread is tight. '
        + 'Informed customers know the true value and trade only when your quote is wrong in their favour.',
    ],
  },
  'adverse-selection': {
    title: 'Adverse selection',
    body: [
      'The customers most eager to trade with you are often the ones who know more. Quote too tight and '
        + 'informed flow picks you off.',
    ],
    example: [
      'True value 156.93, your ask 152.90: an informed customer buys and you lose about 4.03 points × 10 × '
        + '$100 ≈ $4,030.',
    ],
  },
  edge: {
    title: 'Edge',
    body: [
      'How much better your trade price was than the true value, in points per option. Positive edge is '
        + 'profit.',
    ],
    example: [
      'A customer sells to you at your bid of 90.30 and the true value is 107.35: edge +17.05 points, × 10 '
        + 'contracts × $100 ≈ $17,050.',
    ],
  },
  greeks: {
    title: 'The Greeks',
    body: [
      'Numbers that say how an option\'s value changes when one thing changes. Delta: the index. Gamma: how '
        + 'delta itself changes. Theta: time passing. Vega: implied vol.',
    ],
  },
  delta: {
    title: 'Delta',
    body: [
      'How many index units your position acts like: the P&L for a 1-point index move, in units of $100. A '
        + 'call\'s delta is between 0 and 1 per option; a put\'s is between −1 and 0.',
    ],
    example: [
      '20 short calls with delta 0.51 each = −10.2 units; buying 10 index units brings you near zero.',
    ],
  },
  gamma: {
    title: 'Gamma',
    body: [
      'How much delta changes when the index moves 1 point, in index units per point. Short options have '
        + 'negative gamma: delta moves against you on big moves.',
    ],
    example: [
      'Book gamma −0.037: the index +100 points changes delta by −3.7 units.',
    ],
  },
  theta: {
    title: 'Theta',
    body: [
      'Dollars made or lost per calendar day as time passes, all else equal. Long options lose it; short '
        + 'options earn it.',
    ],
    example: [
      '20 short 30-day calls earn about $3,200 a day.',
    ],
  },
  vega: {
    title: 'Vega',
    body: [
      'Dollars made per 1 vol point rise in implied vol. Long options have positive vega; short options '
        + 'negative.',
    ],
    example: [
      '20 short calls: vega −$11,450, so implied vol +2 points ≈ −$22,900.',
    ],
  },
  'target-band': {
    title: 'Target and band',
    body: [
      'In Greek Gym, the desk wants each Greek near a target, and anywhere within ± the band is fine.',
    ],
    example: [
      'Vega target +$8,000, band ±$3,000: anything from $5,000 to $11,000 passes.',
    ],
  },
  'delta-hedging': {
    title: 'Delta hedging',
    body: [
      'Trading index units so your total delta is near zero, so small index moves barely change your P&L. '
        + 'As the index moves, delta changes (gamma), so the hedge must be redone.',
    ],
    example: [
      'Short 10 puts with delta −0.47: your delta is +4.7, so sell 5 index units.',
    ],
  },
  'break-even-move': {
    title: 'Break-even move',
    body: [
      'The daily index move at which a hedged short option\'s gamma loss equals the theta it earns: √(2 × '
        + 'theta ÷ gamma). Moves bigger than this lose money; smaller ones make money. Near the money it is '
        + 'about one day\'s typical move.',
    ],
    example: [
      '10-day put, index 4,804, 15% vol: about 36 points a day.',
    ],
  },
  'gamma-vs-theta': {
    title: 'Gamma vs theta',
    body: [
      'A short option earns theta every day but loses ½ × gamma × move² when the index moves. Which wins '
        + 'depends on whether the moves are bigger or smaller than the break-even move.',
    ],
  },
  'pnl-attribution': {
    title: 'P&L attribution',
    body: [
      'Splitting P&L into its causes: delta (index direction), gamma (size of moves), theta (time), vega '
        + '(implied vol), trading costs, and a residual for everything the simple formulas miss.',
    ],
  },
  residual: {
    title: 'Residual (other)',
    body: [
      'The part of P&L that the Greek formulas don\'t explain, because the Greeks themselves change during '
        + 'big moves. It is usually small.',
    ],
  },
  'trading-cost': {
    title: 'Trading cost',
    body: [
      'What you pay the bid/ask on each trade. In Hedge or Die each index unit traded costs 0.5 points '
        + '($50).',
    ],
  },
  benchmark: {
    title: 'Benchmark (hedging)',
    body: [
      'A simple strategy to compare against: delta-hedge once at the start of each day and hold, on the '
        + 'same market path.',
    ],
  },
  'cost-budget': {
    title: 'Cost budget',
    body: [
      'The most you may spend on trading costs: 1.5 × what the daily benchmark spends on the same path.',
    ],
    example: [
      'The benchmark pays $400, so your budget is $600.',
    ],
  },
  book: {
    title: 'Book',
    body: [
      'All the positions a trader or desk holds together.',
    ],
  },
  'risk-report': {
    title: 'Risk report',
    body: [
      'The desk\'s summary of P&L and risk numbers (DV01, CS01, delta, vega, theta, stress loss) against '
        + 'their limits.',
    ],
  },
  'stress-loss': {
    title: 'Stress loss (worst case)',
    body: [
      'The biggest loss your book would take across a set of standard scenarios, repriced in full. Before a '
        + 'scheduled number, the scenarios are its possible outcomes. Otherwise they are rates up, rates down, '
        + 'risk-off and risk-on.',
    ],
    example: [
      'Worst case −$223,405 (Hot CPI) against $350,199 of headroom.',
    ],
  },
  headroom: {
    title: 'Headroom to the stop',
    body: [
      'How much more you can lose today before the stop-loss: $350,000 plus today\'s P&L.',
    ],
    example: [
      'Down $110,000 on the day: headroom $240,000.',
    ],
  },
  'stop-loss': {
    title: 'Stop-loss (daily loss limit)',
    body: [
      'If the day\'s loss passes $350,000, the book is closed out (flattened) at bid/ask, and later '
        + 'decisions no longer score.',
    ],
  },
  'limit-breach': {
    title: 'Limit breach',
    body: [
      'A risk number outside its limit. A desk must fix it at the first chance; the exam grades down any '
        + 'decision that leaves one in place, unless nothing could fix it.',
    ],
  },
  flatten: {
    title: 'Flatten',
    body: [
      'Close every position, so the book has no risk left (and pays bid/ask to do it).',
    ],
  },
  'scheduled-event': {
    title: 'Scheduled vs unscheduled events',
    body: [
      'Scheduled events (data releases, the Fed) come at known times, so you decide before the number. '
        + 'Unscheduled headlines hit first, and you respond after the market has moved.',
    ],
  },
  consensus: {
    title: 'Consensus',
    body: [
      'What economists expect a data release to show. Markets move on the surprise: the gap between the '
        + 'number and the consensus.',
    ],
    example: [
      'CPI consensus +0.3% m/m; a hot print is higher than that.',
    ],
  },
  cpi: {
    title: 'CPI',
    body: [
      'The Consumer Price Index: the monthly US inflation number. "m/m" means the change from last month. A '
        + 'hot (higher) print pushes yields up, most at the front end.',
    ],
  },
  payrolls: {
    title: 'Payrolls (jobs report)',
    body: [
      'The monthly count of US jobs added, released on a Friday at 08:30 New York time with the '
        + 'unemployment rate. A strong report pushes yields up.',
    ],
  },
  fomc: {
    title: 'FOMC',
    body: [
      'The Fed\'s rate-setting committee. Its decision comes at 14:00 New York time; a "hold" keeps rates '
        + 'unchanged.',
    ],
  },
  'hawkish-dovish': {
    title: 'Hawkish and dovish',
    body: [
      'Hawkish: leaning toward higher rates to fight inflation (yields up). Dovish: leaning toward lower '
        + 'rates (yields down).',
    ],
  },
  'front-end': {
    title: 'Front end and long end',
    body: [
      'The front end is short maturities (2-year and under); the long end is 10 to 30 years.',
    ],
  },
  'off-the-run': {
    title: 'Off-the-run Treasury',
    body: [
      'An older Treasury issue, not the newest one at its maturity. It trades a little less easily, which '
        + 'is why a client pays a dealer to take it.',
    ],
  },
  'client-edge': {
    title: 'Client edge',
    body: [
      'What a dealer earns by trading with a client at a better price than mid.',
    ],
    example: [
      'Buying $10mm at 1/32 under mid earns $10mm × (1/32) ÷ 100 = $3,125.',
    ],
  },
  'flight-to-quality': {
    title: 'Flight to quality, risk-off and risk-on',
    body: [
      'Risk-off (or flight to quality): investors sell stocks and buy Treasuries, so yields and the index '
        + 'fall, vol rises and credit spreads widen. Risk-on is the opposite.',
    ],
  },
  'short-squeeze': {
    title: 'Short squeeze',
    body: [
      'A sharp rally as traders who were short rush to buy back.',
    ],
  },
  'decision-grade': {
    title: 'Best, OK, poor',
    body: [
      'Each exam decision is graded on the information you had when you made it. The grade weighs costs '
        + 'paid, limits left breached and the stress loss against your headroom, never what the market did '
        + 'next.',
    ],
  },
};

const freezeEntry = ({ title, body, example }) => Object.freeze({
  title,
  body: Object.freeze([...body]),
  ...(example ? { example: Object.freeze([...example]) } : {}),
});

/** Frozen map: term id -> { title, body, example? }, in the spec's order. */
export const GLOSSARY = Object.freeze(Object.fromEntries(
  Object.entries(ENTRIES).map(([id, value]) => [id, freezeEntry(value)]),
));
