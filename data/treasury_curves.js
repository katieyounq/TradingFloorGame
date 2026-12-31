/**
 * Historical US Treasury yield curves for Level 4 "Curve Trader".
 *
 * Source: FRED (Federal Reserve Bank of St. Louis), daily constant-maturity Treasury yields from the Federal
 * Reserve Board's H.15 release. Series used, one per tenor:
 *   DGS3MO -> 0.25y, DGS2 -> 2y, DGS5 -> 5y, DGS10 -> 10y, DGS30 -> 30y.
 * Values are the published percentages for each date, converted to decimals (already whole bp). They are real
 * history, so some lie outside the simulated realism band (e.g. 7%+ in 1994, near-zero bills in 2011 and 2021).
 * The 30-year series was discontinued from 2002-02-18 to 2006-02-08 (no 30-year bonds were being issued), so no
 * episode uses dates in that window.
 *
 * Each episode's context is one line of macro background that was public on `date` (no hindsight); outcome is one
 * factual line on what happened by `nextDate`, shown only after the trade.
 * Shipped as an ES module so the page needs no network access. EPISODES is deep-frozen (read-only).
 */
export const SOURCE = 'FRED, Board of Governors of the Federal Reserve System (H.15)';

/** Freezes an object and everything inside it, so the historical data cannot be changed at runtime. */
function deepFreeze(value) {
  Object.values(value).forEach((child) => {
    if (typeof child === 'object' && child !== null) deepFreeze(child);
  });
  return Object.freeze(value);
}

export const EPISODES = deepFreeze([
  {
    id: '1994-fed-first-hike',
    date: '1994-02-07',
    nextDate: '1994-05-06',
    context: 'The Fed raised rates on Friday for the first time since 1989; inflation is low but the economy is growing fast.',
    outcome: 'The Fed raised rates again in March and April, and kept hiking until its rate reached 6% in February 1995.',
    curveNow: { date: '1994-02-07', yields: { 0.25: 0.0331, 2: 0.0441, 5: 0.0536, 10: 0.0596, 30: 0.0638 } },
    curveNext: { date: '1994-05-06', yields: { 0.25: 0.043, 2: 0.0612, 5: 0.0695, 10: 0.0735, 30: 0.0753 } },
  },
  {
    id: '1998-russia-default',
    date: '1998-08-31',
    nextDate: '1998-10-30',
    context: 'Russia defaulted on its debt this month; global markets are in turmoil and investors are rushing into Treasuries.',
    outcome: 'The New York Fed organised a rescue of the hedge fund LTCM; the Fed then cut rates on 29 September and again on 15 October.',
    curveNow: { date: '1998-08-31', yields: { 0.25: 0.0496, 2: 0.0491, 5: 0.0491, 10: 0.0505, 30: 0.053 } },
    curveNext: { date: '1998-10-30', yields: { 0.25: 0.0433, 2: 0.0412, 5: 0.0424, 10: 0.0464, 30: 0.0515 } },
  },
  {
    id: '2000-fed-tightening',
    date: '2000-01-14',
    nextDate: '2000-03-14',
    context: 'The Fed has raised rates three times since June 1999; unemployment is about 4%, a 30-year low.',
    outcome: 'The Fed hiked again on 2 February; the Treasury began buying back long bonds, long yields fell and the curve inverted.',
    curveNow: { date: '2000-01-14', yields: { 0.25: 0.0541, 2: 0.0644, 5: 0.0659, 10: 0.0669, 30: 0.0669 } },
    curveNext: { date: '2000-03-14', yields: { 0.25: 0.0587, 2: 0.0648, 5: 0.0652, 10: 0.0631, 30: 0.0611 } },
  },
  {
    id: '2001-surprise-cut',
    date: '2001-01-04',
    nextDate: '2001-03-30',
    context: 'Yesterday the Fed cut rates by 0.5% between meetings, a surprise move, as the economy slows.',
    outcome: 'The Fed cut rates by another 0.5% on 31 January and again on 20 March, to 5%.',
    curveNow: { date: '2001-01-04', yields: { 0.25: 0.0537, 2: 0.0477, 5: 0.0482, 10: 0.0503, 30: 0.0544 } },
    curveNext: { date: '2001-03-30', yields: { 0.25: 0.043, 2: 0.0418, 5: 0.0462, 10: 0.0493, 30: 0.0546 } },
  },
  {
    id: '2007-subprime-freeze',
    date: '2007-08-10',
    nextDate: '2007-10-10',
    context: 'BNP Paribas froze three funds over US subprime losses yesterday; central banks are injecting cash into money markets.',
    outcome: 'The Fed cut its discount rate on 17 August, then cut its policy rate by 0.5% to 4.75% on 18 September.',
    curveNow: { date: '2007-08-10', yields: { 0.25: 0.0457, 2: 0.0447, 5: 0.0459, 10: 0.0481, 30: 0.0503 } },
    curveNext: { date: '2007-10-10', yields: { 0.25: 0.0406, 2: 0.0415, 5: 0.0437, 10: 0.0465, 30: 0.0486 } },
  },
  {
    id: '2008-lehman',
    date: '2008-09-15',
    nextDate: '2008-11-14',
    context: 'Lehman Brothers filed for bankruptcy today; the financial crisis is deepening.',
    outcome: 'The Fed rescued AIG, Congress passed the $700 billion TARP bailout and the Fed cut rates to 1% by 29 October.',
    curveNow: { date: '2008-09-15', yields: { 0.25: 0.0102, 2: 0.0178, 5: 0.0259, 10: 0.0347, 30: 0.0412 } },
    curveNext: { date: '2008-11-14', yields: { 0.25: 0.0015, 2: 0.0122, 5: 0.0233, 10: 0.0372, 30: 0.0422 } },
  },
  {
    id: '2011-debt-ceiling',
    date: '2011-08-05',
    nextDate: '2011-10-05',
    context: 'A debt-ceiling deal passed this week after a long standoff; the euro-zone debt crisis is worsening and stocks have fallen sharply.',
    outcome: 'S&P cut the US AAA rating that evening; the Fed pledged near-zero rates to mid-2013 and in September launched Operation Twist.',
    curveNow: { date: '2011-08-05', yields: { 0.25: 0.0001, 2: 0.0028, 5: 0.0123, 10: 0.0258, 30: 0.0382 } },
    curveNext: { date: '2011-10-05', yields: { 0.25: 0, 2: 0.0025, 5: 0.0096, 10: 0.0192, 30: 0.0287 } },
  },
  {
    id: '2013-taper-talk',
    date: '2013-05-23',
    nextDate: '2013-07-08',
    context: 'Fed Chair Bernanke said yesterday the Fed could slow its bond buying (QE) in the next few meetings; the policy rate is near zero.',
    outcome: 'In June Bernanke said QE could slow later in 2013 and end by mid-2014; in this \'taper tantrum\' the 10-year rose from 2.02% to 2.65%.',
    curveNow: { date: '2013-05-23', yields: { 0.25: 0.0005, 2: 0.0026, 5: 0.0091, 10: 0.0202, 30: 0.032 } },
    curveNext: { date: '2013-07-08', yields: { 0.25: 0.0005, 2: 0.0037, 5: 0.0151, 10: 0.0265, 30: 0.0363 } },
  },
  {
    id: '2015-liftoff',
    date: '2015-12-17',
    nextDate: '2016-02-17',
    context: 'The Fed raised rates yesterday for the first time since 2006, by 0.25%; inflation is still below its 2% goal.',
    outcome: 'Oil fell below $30 a barrel and stocks slid in January; the Fed held rates and long Treasury yields fell.',
    curveNow: { date: '2015-12-17', yields: { 0.25: 0.0023, 2: 0.01, 5: 0.0173, 10: 0.0224, 30: 0.0294 } },
    curveNext: { date: '2016-02-17', yields: { 0.25: 0.003, 2: 0.0074, 5: 0.0126, 10: 0.0181, 30: 0.0268 } },
  },
  {
    id: '2019-trade-war',
    date: '2019-06-03',
    nextDate: '2019-08-28',
    context: 'The US raised tariffs on Chinese goods in May and has threatened tariffs on Mexico; markets now expect Fed rate cuts.',
    outcome: 'The Fed cut rates on 31 July, its first cut since 2008; in August the 10-year yield fell below the 2-year for the first time since 2007.',
    curveNow: { date: '2019-06-03', yields: { 0.25: 0.0235, 2: 0.0182, 5: 0.0183, 10: 0.0207, 30: 0.0253 } },
    curveNext: { date: '2019-08-28', yields: { 0.25: 0.0199, 2: 0.015, 5: 0.0137, 10: 0.0147, 30: 0.0194 } },
  },
  {
    id: '2021-reopening',
    date: '2021-02-01',
    nextDate: '2021-03-31',
    context: 'Covid vaccines are being rolled out and Congress is debating a $1.9 trillion stimulus plan; the Fed policy rate is near zero.',
    outcome: 'The $1.9 trillion stimulus became law on 11 March; the Fed held rates near zero and the 10-year yield rose from 1.09% to 1.74%.',
    curveNow: { date: '2021-02-01', yields: { 0.25: 0.0007, 2: 0.0011, 5: 0.0042, 10: 0.0109, 30: 0.0184 } },
    curveNext: { date: '2021-03-31', yields: { 0.25: 0.0003, 2: 0.0016, 5: 0.0092, 10: 0.0174, 30: 0.0241 } },
  },
  {
    id: '2022-jumbo-hike',
    date: '2022-06-16',
    nextDate: '2022-08-16',
    context: 'The Fed raised rates by 0.75% yesterday, its biggest hike since 1994, after inflation hit a 40-year high.',
    outcome: 'The Fed raised rates by another 0.75% on 27 July; recession fears grew and the 2-year yield rose well above the 10-year.',
    curveNow: { date: '2022-06-16', yields: { 0.25: 0.0159, 2: 0.0314, 5: 0.0335, 10: 0.0328, 30: 0.0335 } },
    curveNext: { date: '2022-08-16', yields: { 0.25: 0.027, 2: 0.0325, 5: 0.0295, 10: 0.0282, 30: 0.0311 } },
  },
]);
