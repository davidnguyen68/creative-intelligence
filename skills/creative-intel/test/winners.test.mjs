// Intent (CRI-2 part own-winners): rank the studio's own videos by their past Google and Meta results, keep each app's top
// ones that have a YouTube link to read, and refuse to rank on thin or missing evidence. Link shapes below are the ones the
// Creative videos lists really hold; IDs and numbers are typed so each expected value can be worked out by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { digest, normalizeVideos, parseCsv, parseResults, parseWinnersSettings, rankWinners, resultsLine, validateHooks, winnersSettings, youtubeIds, youtubeUrl } from '../lib/winners.mjs';

const A = 'AAAAAAAAAA1'; const B = 'BBBBBBBBBB2'; const C = 'CCCCCCCCCC3'; const E = 'EEEEEEEEEE5'; const F = 'FFFFFFFFFF6';
const videos = normalizeVideos([
  { title: 'Haru Losing Freeze', links: [`https://youtube.com/shorts/${A}?feature=share`], concept: 'Losing' },
  { title: 'Haru Wining B Christmas', links: [`https://youtu.be/${B}`, 'Link'] },
  { title: 'Haru Gameplay jail 2', links: [`https://www.youtube.com/watch?v=${C}&t=3s`] },
  { title: 'Haru Meme Losing 16:9', links: [] },
  { title: 'Haru Small test', links: [`https://youtu.be/${E}`] },
  { title: 'Haru Few installs', links: [`https://youtu.be/${F}`] }
]);
const CSV = [
  'Video,Network,Spend,Impressions,Installs,D7_Value',
  `https://youtu.be/${A},google,$518,"410,000",820,400`,
  `${A},meta,100,50000,150,`,
  `https://www.youtube.com/watch?v=${B},google,4300,3000000,4500,4000`,
  `https://youtu.be/${C},google,7200,4800000,6000,7500`,
  `https://youtu.be/${E},google,60,40000,30,10`,
  `https://youtu.be/${F},google,300,10000,20,5`,
  'Haru Meme Losing 16:9,meta,500,100000,400,300',
  'ZZZZZZZZZZ9,google,250,90000,200,100'
].join('\n');

test('YouTube IDs come from watch, youtu.be and shorts links, and a plain word is never taken for an ID', () => {
  assert.deepEqual(youtubeIds(`https://youtube.com/shorts/${A}?feature=share`), [A]);
  assert.deepEqual(youtubeIds(`see https://youtu.be/${B} and https://m.youtube.com/watch?v=${C}&list=x`), [B, C]);
  assert.deepEqual(youtubeIds('Quick_combo'), []);
  assert.deepEqual(youtubeIds('https://evil.example/watch?v=AAAAAAAAAA1'), []);
  assert.equal(youtubeUrl(A), `https://www.youtube.com/watch?v=${A}`);
  assert.throws(() => youtubeUrl('not-an-id'), /Not a YouTube video ID/);
});

test('a results export keeps quoted numbers and commas, and refuses a bad network, a missing column or a negative number', () => {
  assert.deepEqual(parseCsv('a,b\n"x, y","say ""hi"""\n'), [['a', 'b'], ['x, y', 'say "hi"']]);
  const rows = parseResults(CSV);
  assert.equal(rows.length, 8);
  assert.deepEqual([rows[0].id, rows[0].spend, rows[0].impressions, rows[0].d7Value], [A, 518, 410000, 400]);
  assert.equal(rows[1].d7Value, null);
  assert.equal(rows[6].id, null); assert.equal(rows[6].title, 'haru meme losing 16:9');
  assert.throws(() => parseResults('video,network,spend,impressions,installs\nx,tiktok,1,1,1'), /line 2: network must be google or meta/);
  assert.throws(() => parseResults('video,network,spend,impressions\nx,meta,1,1'), /needs a installs column/);
  assert.throws(() => parseResults('video,network,spend,impressions,installs\nx,meta,-5,1,1'), /spend is not a number/);
  assert.throws(() => parseResults('video,network,spend,impressions,installs\nx,meta,1,1,'), /all required/);
});

test('videos are ranked by installs per 1,000 impressions, each network against its own average, with the floors and the no-link rule applied', () => {
  const r = rankWinners({ videos, results: parseResults(CSV) });
  assert.deepEqual(r.picks.map(p => [p.rank, p.id, p.ipm, p.installs, p.spend]), [[1, A, 2.11, 970, 618], [2, B, 1.5, 4500, 4300], [3, C, 1.25, 6000, 7200]]);
  // Google's own pooled rate is 11,570 installs over 8,350,000 impressions (1.3856 per 1,000) and Meta's 550 over 150,000 (3.667).
  // A: (410,000 * 2.0/1.3856 + 50,000 * 3.0/3.667) / 460,000 = 1.3754; B: 1.5/1.3856 = 1.0826; C: 1.25/1.3856 = 0.9021.
  assert.deepEqual(r.picks.map(p => p.index), [1.38, 1.08, 0.9]);
  assert.deepEqual(r.picks[0].networks, ['google', 'meta']);
  assert.equal(r.eligible, 3);
  assert.deepEqual(r.skipped, { noLink: 1, belowFloor: 2, noValue: 0, unmatched: { rows: 1, spend: 250 }, ambiguousTitles: 0 });
});

test('one network, the top count and a stricter floor change who is picked', () => {
  const google = rankWinners({ videos, results: parseResults(CSV), network: 'google', top: 2 });
  assert.deepEqual(google.picks.map(p => [p.id, p.ipm]), [[A, 2], [B, 1.5]]);
  const meta = rankWinners({ videos, results: parseResults(CSV), network: 'meta' });
  assert.deepEqual(meta.picks.map(p => [p.id, p.ipm]), [[A, 3]]);
  const strict = rankWinners({ videos, results: parseResults(CSV), minSpend: 1000 });
  assert.deepEqual(strict.picks.map(p => p.id), [B, C]);
});

test('ranking by 7-day payback needs the value for every row of a video, and leaves out a video without it', () => {
  const r = rankWinners({ videos, results: parseResults(CSV), rankBy: 'd7_roas' });
  assert.deepEqual(r.picks.map(p => [p.id, p.d7Roas]), [[C, 1.042], [B, 0.93]]);
  assert.equal(r.skipped.noValue, 1);
  assert.throws(() => rankWinners({ videos, results: parseResults('video,network,spend,impressions,installs\nx,meta,1,1,1'), rankBy: 'd7_roas' }), /needs a d7_value or d7_ad_revenue column/);
});

test('a title shared by two list rows is not guessed at', () => {
  const twin = normalizeVideos([{ title: 'Same', links: [`https://youtu.be/${A}`] }, { title: 'Same', links: [`https://youtu.be/${B}`] }]);
  const r = rankWinners({ videos: twin, results: parseResults('video,network,spend,impressions,installs\nSame,meta,500,1000,400'), minSpend: 0 });
  assert.equal(r.picks.length, 0); assert.equal(r.skipped.ambiguousTitles, 1);
});

test('the approved card names the rule and the winners, and reads back only what it still lists', () => {
  const r = rankWinners({ videos, results: parseResults(CSV) });
  const text = winnersSettings({ picks: r.picks, rankBy: 'ipm', network: 'all', minSpend: 100, minInstalls: 40, resultsDigest: digest(CSV) });
  assert.match(text, /^Rank by: ipm\nNetwork: all\nMin spend: 100\nMin installs: 40\nResults: [0-9a-f]{16}\nWinner: AAAAAAAAAA1 \| #1 Haru Losing Freeze, 2.11 installs per 1,000 impressions \(1.38 times a typical video of each of those networks\), 970 installs, \$618 spend/);
  assert.deepEqual(parseWinnersSettings(text).ids, [A, B, C]);
  assert.deepEqual(parseWinnersSettings(text.split('\n').filter(l => !l.includes(B)).join('\n')).ids, [A, C]);
  assert.throws(() => parseWinnersSettings(text.replace(/Results: .*/, 'Results: nope')), /no valid rank rule or results digest/);
  assert.throws(() => parseWinnersSettings(`${text}\nWinner: ${A} | again`), /1 to 20 different YouTube video IDs/);
  assert.throws(() => parseWinnersSettings(`${text}\nWinner: https://evil.example/x | y`), /YouTube video IDs/);
});

test('hooks must cite winners whose teardown is saved', () => {
  const ok = { summary: 's', hooks: [{ title: 't', what: 'w', videos: [A], so_what: 'x' }] };
  assert.equal(validateHooks(ok, [A, B]).hooks[0].videos[0], A);
  assert.throws(() => validateHooks({ ...ok, hooks: [{ ...ok.hooks[0], videos: [C] }] }, [A, B]), /no saved teardown: CCCCCCCCCC3/);
  assert.throws(() => validateHooks({ ...ok, hooks: [{ ...ok.hooks[0], videos: [] }] }, [A]), /at least one saved winner/);
  assert.throws(() => validateHooks({ summary: 's', hooks: [] }, [A]), /1 to 6 hooks/);
});

// Intent (CRI-22 winner_rule h): Google and Meta are not compared raw, the label says impressions, and a game that earns from
// ads ranks on ad revenue as the 7-day value.
test('a Meta video at 3 installs per 1,000 impressions does not outrank a Google one at 2 when Meta runs at 4 and Google at 1', () => {
  const X = 'XXXXXXXXXX1'; const Y = 'YYYYYYYYYY2';
  const vids = normalizeVideos([{ title: 'X', links: [`https://youtu.be/${X}`] }, { title: 'Y', links: [`https://youtu.be/${Y}`] }]);
  const csv = ['video,network,spend,impressions,installs',
    `${X},meta,500,100000,300`, 'filler m,meta,500,100000,500', // Meta pooled 800 / 200,000 = 4 per 1,000; X is 3, so 0.75 of typical
    `${Y},google,500,100000,200`, 'filler g,google,500,300000,100'].join('\n'); // Google pooled 300 / 400,000 = 0.75; Y is 2, so 2.67 of typical
  const r = rankWinners({ videos: vids, results: parseResults(csv) });
  assert.deepEqual(r.picks.map(p => [p.id, p.ipm, p.index]), [[Y, 2, 2.67], [X, 3, 0.75]]);
  assert.match(resultsLine(r.picks[0]), /^2 installs per 1,000 impressions \(2\.67 times a typical video of that network\)/);
});

test('a 7-day ad revenue column is the 7-day value, is named as ad revenue, and cannot be given beside d7_value', () => {
  const csv = 'video,network,spend,impressions,installs,d7_ad_revenue\n' + `${A},google,1000,500000,800,900\n${B},google,1000,500000,700,1200`;
  const r = rankWinners({ videos, results: parseResults(csv), rankBy: 'd7_roas', minSpend: 0 });
  assert.deepEqual(r.picks.map(p => [p.id, p.d7Roas, p.d7Kind]), [[B, 1.2, 'ad revenue'], [A, 0.9, 'ad revenue']]);
  assert.match(resultsLine(r.picks[0]), /7-day ad revenue payback 1\.2/);
  assert.match(resultsLine(rankWinners({ videos, results: parseResults(CSV), rankBy: 'd7_roas' }).picks[0]), /7-day payback 1\.04/);
  assert.throws(() => parseResults('video,network,spend,impressions,installs,d7_value,d7_ad_revenue\nx,meta,1,1,1,1,1'), /not both/);
});
