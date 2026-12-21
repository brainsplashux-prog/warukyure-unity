/* DEVのページ専用のお試し（見た目の確認用）。2026-12-22
   DEVのURLの時だけ、開始・進行・結果の返事をこのページの中で作る。
   サーバーへはつながず、宝石もメダルも利用者の記録も動かない。本番のURLでは何もしない。 */
(function () {
  if (location.pathname.indexOf('/game/jem-warukyure-dev/') !== 0) return;
  var GAME = /^https:\/\/svixy4jdl5\.execute-api\.ap-northeast-1\.amazonaws\.com/, PF = '/api/v1/games/jem-warukyure/';
  var token = 'dev-trial', wallet = 0, ballMask = 0, run = null, playN = 0, lastPayout = 0, lastAsset = 'GEM_RUBY', lastRate = 1, orig = window.fetch;
  // 共通 jem-selector の catalog 正本（shared/jem-selector/v1/catalog.js）と同じ4種。
  var gems = { GEM_RUBY: 500, GEM_EMERALD: 500, GEM_CITRINE: 500, GEM_SAPPHIRE: 500 };
  function res(o, status) { return Promise.resolve(new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json' } })); }
  // ゲーム本体は送る中身をBlobで渡す。文字・配列・Blobのどれでも読めるようにResponse経由で読む。
  function body(init) { var b = init && init.body; return b ? new Response(b).text().then(JSON.parse) : Promise.resolve({}); }
  function assets() { return Object.keys(gems).map(function (k) { return { asset_code: k, available_units: gems[k] }; }); }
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
    if (path === '/api/v1/missions/current') return { ok: true, mission: { no: 1, metric: 'plays', threshold: 1, cost_medal: 1, reward_rank: 'C' }, progress: 0, state: 'active' };
    if (path === '/api/v1/wallet/balance') return { ok: true, wallet_version: 1, assets: assets() };
    if (path === PF + 'launch') return { ok: true, launch_code: 'dev-trial' };
    if (path === PF + 'token') return { ok: true, play_token: 'dev-trial' };
    if (path === PF + 'plays') {
      run = 'dev-trial-' + Date.now();
      lastAsset = q.asset_code || 'GEM_RUBY'; lastRate = q.rate || 1;
      return { ok: true, run_id: run, state: 'PREPARED', asset_code: lastAsset, bet: lastRate, expires_at: Date.now() + 600000 };
    }
    m = /^\/api\/v1\/games\/jem-warukyure\/plays\/([^/]+)\/resolve$/.exec(path);
    if (m) return { ok: true, run_id: m[1], state: 'SETTLED', payout: lastPayout, wallet_version: 1 };
    m = /^\/api\/v1\/games\/jem-warukyure\/plays\/([^/]+)\/abort$/.exec(path);
    if (m) return { ok: true, run_id: m[1], refunded: true, refund_amount: 0, state: 'ABORTED', idempotent: false };
    return { ok: true };
  }
  // 結果は決まった並び（はずれ→数字の当たり→はずれ→…）で返す。抽選はしない。
  // 停止位置・玉の行き先・結果の数字は C#（BuildLampPath/ShowNormalResult）の表示側の計算に合わせる。
  function result(q) {
    var bets = (q.bets || []).slice().sort(function (a, b) { return a - b; });
    var wager = bets.length * lastRate;
    var win = playN % 2 === 1;
    playN++;
    var r = { ok: true, runId: q.runId, pathId: 'outer', track: 'outer', bets: bets, state: null };
    if (win) {
      var gain = 6 * lastRate;
      r.stopId = 'o_22'; r.primaryType = 'number'; r.number = 3; r.multiplier = 2;
      r.awardBreakdown = { wager: wager, number: gain, castle: 0, jackpot: 0, total: gain, net: gain - wager };
      r.fx = { tier: 'big', amount: gain }; r.effectTier = 1;
    } else {
      r.stopId = 'o_10'; r.primaryType = 'out'; r.number = 0; r.multiplier = 0;
      r.awardBreakdown = { wager: wager, number: 0, castle: 0, jackpot: 0, total: 0, net: -wager };
      r.effectTier = 0;
    }
    lastPayout = r.awardBreakdown.total;
    if (gems[lastAsset] != null) gems[lastAsset] += r.awardBreakdown.net;
    r.state = { wallet: wallet, ballMask: ballMask, ballMaskBet: lastRate };
    return r;
  }
  function game(q) {
    if (q.action === 'init' || q.action === 'auth')
      return { uid: 'dev-trial', token: token, state: { wallet: wallet, ballMask: ballMask, ballMaskBet: q.bet || 1 }, missionBet: q.bet || 1 };
    if (q.action === 'state')
      return { state: { wallet: wallet, ballMask: ballMask, ballMaskBet: q.bet || 1 }, missionBet: q.bet || 1 };
    if (q.action === 'prepare')
      return { runId: q.runId, masterVersion: 1, configVersion: 1, betOptions: [2, 4, 6, 8, 20], wagerPerBet: lastRate, missionBet: lastRate };
    if (q.action === 's2s_commit') return { ok: true, idempotent: true };
    if (q.action === 'resolve') return result(q);
    return { ok: true, runId: q.runId };
  }
})();
