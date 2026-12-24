/* DEVのページ専用のお試し（見た目の確認用）。2026-12-22
   DEVのURLの時だけ、開始・進行・結果の返事をこのページの中で作る。
   サーバーへはつながず、メダルも宝石も利用者の記録も動かない。本番のURLでは何もしない。 */
(function () {
  if (location.pathname.indexOf('/game/warukyure-dev/') !== 0) return;
  var GAME = /^https:\/\/b5yl9sml5l\.execute-api\.ap-northeast-1\.amazonaws\.com/, PF = '/api/v1/games/warukyure/';
  var token = 'dev-trial', wallet = 10000, ballMask = 0, run = null, playN = 0, lastPayout = 0, orig = window.fetch;
  function res(o, status) { return Promise.resolve(new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json' } })); }
  // ゲーム本体は送る中身をBlobで渡す。文字・配列・Blobのどれでも読めるようにResponse経由で読む。
  function body(init) { var b = init && init.body; return b ? new Response(b).text().then(JSON.parse) : Promise.resolve({}); }
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || String(input);
    var u = new URL(url, location.href);
    if (GAME.test(url)) return body(init).then(function (q) { return res(game(q)); });
    var p = u.origin === location.origin ? u.pathname.replace(/^\/portal(?:-dev)?/, '') : '';
    if (p === '/api/v1/missions/current' || p === '/api/v1/wallet/balance' || p.indexOf(PF) === 0) return body(init).then(function (q) { return res(pf(p, q)); });
    return orig.apply(this, arguments);
  };
  function pf(path, q) {
    var m;
    if (path === '/api/v1/missions/current') return { ok: true, mission: { no: 1, metric: 'plays', threshold: 1, cost_medal: 100, reward_rank: 'C' }, progress: 0, state: 'active' };
    if (path === '/api/v1/wallet/balance') return { ok: true, wallet_version: 1, assets: [{ asset_code: 'MEDAL', available_units: wallet }] };
    if (path === PF + 'launch') return { ok: true, launch_code: 'dev-trial' };
    if (path === PF + 'token') return { ok: true, play_token: 'dev-trial' };
    if (path === PF + 'plays') {
      run = 'dev-trial-' + Date.now();
      return { ok: true, run_id: run, state: 'PREPARED', asset_code: 'MEDAL', bet: 100, expires_at: Date.now() + 600000 };
    }
    m = /^\/api\/v1\/games\/warukyure\/plays\/([^/]+)\/resolve$/.exec(path);
    if (m) return { ok: true, run_id: m[1], state: 'SETTLED', payout: lastPayout, wallet_version: 1 };
    m = /^\/api\/v1\/games\/warukyure\/plays\/([^/]+)\/abort$/.exec(path);
    if (m) return { ok: true, run_id: m[1], refunded: true, refund_amount: 0, state: 'ABORTED', idempotent: false };
    return { ok: true };
  }
  // 結果は決まった並び（はずれ→数字の当たり→はずれ→…）で返す。抽選はしない。
  // 停止位置・玉の行き先・結果の数字は C#（BuildLampPath/ShowNormalResult）の表示側の計算に合わせる。
  function result(q) {
    var bets = (q.bets || []).slice().sort(function (a, b) { return a - b; });
    var wager = bets.length * 100;
    var win = playN % 2 === 1;
    playN++;
    var r = { ok: true, runId: q.runId, pathId: 'outer', track: 'outer', bets: bets, state: null };
    if (win) {
      r.stopId = 'o_22'; r.primaryType = 'number'; r.number = 3; r.multiplier = 2;
      r.awardBreakdown = { wager: wager, number: 600, castle: 0, jackpot: 0, total: 600, net: 600 - wager };
      r.fx = { tier: 'big', amount: 600 }; r.effectTier = 1;
    } else {
      r.stopId = 'o_10'; r.primaryType = 'out'; r.number = 0; r.multiplier = 0;
      r.awardBreakdown = { wager: wager, number: 0, castle: 0, jackpot: 0, total: 0, net: -wager };
      r.effectTier = 0;
    }
    lastPayout = r.awardBreakdown.total;
    wallet += r.awardBreakdown.net;
    r.state = { wallet: wallet, ballMask: ballMask, ballMaskBet: 100 };
    return r;
  }
  function game(q) {
    if (q.action === 'init' || q.action === 'auth')
      return { uid: 'dev-trial', token: token, state: { wallet: wallet, ballMask: ballMask, ballMaskBet: q.bet || 100 }, missionBet: 100 };
    if (q.action === 'state')
      return { state: { wallet: wallet, ballMask: ballMask, ballMaskBet: q.bet || 100 }, missionBet: 100 };
    if (q.action === 'prepare')
      return { runId: q.runId, masterVersion: 1, configVersion: 1, betOptions: [2, 4, 6, 8, 20], wagerPerBet: 100, missionBet: 100 };
    if (q.action === 's2s_commit') return { ok: true, idempotent: true };
    if (q.action === 'resolve') return result(q);
    return { ok: true, runId: q.runId };
  }
})();
