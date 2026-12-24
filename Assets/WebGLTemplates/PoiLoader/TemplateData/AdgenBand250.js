/* ADGEN_BAND_320x250_DEV: 2026-12-22 [社長確定]「それ以外はOK」（問い=見本のとおりDEVに作っていい？）。WARUQ0 QUEST（宝石版） のアドジェネ帯を 320x250 にする。
   本番の面は本番の枠 228177、DEV はテスト枠で出す。
   共通部品 poi-a8-footer.js は既にある window.poiAdgenBand を上書きしないので、先に読むだけで差し替わる。
   DEV の中身は公式テスト広告 300x250=48549（320x250 の公式テストIDは無い）で、表示・クリックの記録は送らない。 */
(function () {
  var DEV = location.pathname.indexOf('/game/jem-warukyure-dev/') === 0;
  if (!DEV && location.pathname.indexOf('/game/jem-warukyure/') !== 0) return;
  var W = 320, band = null, mode = '', last = '';
  var S3 = 'https://poicasi-lp.s3.ap-northeast-1.amazonaws.com';
  // 広告が見えたかを知らせてくれる枠ページ（TemplateData/adgen-top.html）。本体のログイン情報に触れない S3 の直URLで読む
  var VER = (/[?&]v=([^&]+)/.exec((document.currentScript || {}).src || '') || [])[1] || String(Date.now());
  var FRAME = S3 + (DEV ? '/game/jem-warukyure-dev/' : '/game/jem-warukyure/') + 'TemplateData/adgen-top.html?v=' + VER;
  var GAME = 'jem-warukyure' + (DEV ? '-dev' : ''), LOG = 'https://lp.poicasi.co.jp/game/jem-warukyure' + (DEV ? '-dev' : '') + '/TemplateData/adgen-top.html';
  // tall=場所320x250（中身は300x250）／low=低い画面・横長は従来の320x100
  var MODES = {
    tall: { h: 250, fw: 300, slot: DEV ? '48549' : '228177', src: FRAME + '&id=' + (DEV ? '48549' : '228177') },
    low: { h: 100, fw: 320, slot: DEV ? '48548' : '227859', src: FRAME + '&id=' + (DEV ? '48548' : '227859') }
  };
  function headerBottom() {
    var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--poi-stage-top'));
    if (isFinite(v)) return v;
    var h = document.querySelector('.poicasi-chrome-header');
    return h ? h.getBoundingClientRect().bottom : 0;
  }
  // 画面の寸法から「大きい広告を出すか」と置き場所を決める。ゲーム側（C#）も reserve() でこの結果だけを使う。
  function measure() {
    var c = document.querySelector('#unity-canvas'), r = c && c.getBoundingClientRect();
    if (!r || !(r.width > 0) || !(r.height > 0)) return null;
    return decide(r, headerBottom());
  }
  // WarukyureBoard.cs（幅720基準・広告の場所の下端405・盤面の高さ697）と同じ数字。
  // 盤面が今の大きさの85%を下回る低い画面では小さい広告のままにする。
  function decide(r, head) {
    var h = r.height * 720 / r.width, ad = (head - r.top + 250) * 720 / r.width;
    var ratio = Math.min(1, (h - Math.max(405, ad)) / 697);
    var tall = r.width <= r.height && r.width >= W && ratio >= 0.85;
    var top = tall ? head : head + (r.width * 9 / 16 - 100) / 2;
    return { tall: tall, top: top, cx: r.left + r.width / 2, fraction: (head - r.top + 250) / r.height };
  }
  function put(key, value) { if (band.style[key] !== value) band.style[key] = value; }
  function layout() {
    if (!band) return null;
    var g = measure();
    if (!g) return null;
    setMode(g.tall ? 'tall' : 'low');
    put('top', Math.max(0, g.top) + 'px');
    put('left', Math.max(0, g.cx - W / 2) + 'px');
    var now = JSON.stringify(g);
    if (now !== last) { last = now; changed(); }
    return g;
  }
  // ゲーム側が毎フレーム読む。大きい広告を出している間だけ、canvas の高さに対する割合を返す（それ以外は0＝今の配置のまま）。
  function reserve() {
    try {
      if (!band || band.style.display === 'none') return 0;
      var g = layout();
      return g && g.tall ? g.fraction : 0;
    } catch (e) { return 0; }
  }
  // 広告が出た・消えた・動いた時。ページ側の部品（宝石えらびの窓・チップ・音声ボタン）の位置を合わせ直す
  function changed() {
    var g = info(), h = document.documentElement;
    h.classList.toggle('poi-ad250', !!g);
    h.style.setProperty('--ad250-bottom', (g ? g.top + 250 : 0) + 'px');
    dispatchEvent(new Event('poi-band250-layout'));
    // 共通ヘッダーの音声ボタンは画面の大きさが変わった時だけ位置を計算し直すので、合図を送る
    setTimeout(function () { dispatchEvent(new Event('resize')); }, 0);
  }
  // 宝石の数をえらぶ窓は縦に長く、広告の下に収まらない。窓が広告に重なっている間だけ広告を隠す（場所は空けたまま＝ゲームの画面は動かない）
  function yieldToSheet() {
    if (!band || band.style.display === 'none') return;
    var b = band.getBoundingClientRect(), hit = [].some.call(document.querySelectorAll('.pjsel-sheet, .pjsel-panel-box, .jemsel-panel-box'), function (e) {
      var r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.top < b.bottom - 1 && r.bottom > b.top + 1 && getComputedStyle(e).visibility !== 'hidden';
    });
    band.style.visibility = hit ? 'hidden' : 'visible';
  }
  // 大きい広告を出している間の寸法（出していない時は null）。ページ側の部品の位置合わせに使う
  function info() {
    var g = band && band.style.display !== 'none' ? measure() : null;
    return g && g.tall ? g : null;
  }
  // 共通ヘッダーの部品の音声ボタンが見る「広告の下端」（幅 ref 基準・ヘッダー下端から）
  function refBottom(ref) {
    var g = info(), c = document.querySelector('#unity-canvas'), w = c ? c.getBoundingClientRect().width : 0;
    return Math.max(ref * 9 / 16, g && w > 0 ? 250 * ref / w : 0);
  }
  function setMode(next) {
    if (mode === next) return;
    mode = next;
    spare = false;
    band.style.height = MODES[mode].h + 'px';
    mount();
  }
  // 今読む広告。大きい枠で広告が返らない時は、同じ場所の真ん中に 320x100 の枠を出す（場所の高さは変えない＝ゲームの画面は動かない）
  function ad() { return spare ? MODES.low : MODES[mode]; }
  function mount() {
    var m = ad(), gap = (MODES[mode].h - m.h) / 2, old = band.querySelector('iframe'), f = document.createElement('iframe');
    if (old) old.remove();
    f.title = '広告';
    f.width = String(m.fw);
    f.height = String(m.h);
    f.setAttribute('scrolling', 'no');
    f.setAttribute('frameborder', '0');
    f.setAttribute('style', 'display:block;width:' + m.fw + 'px;height:' + m.h + 'px;border:0;margin:' + gap + 'px auto;overflow:hidden;background:transparent');
    f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation');
    f.src = m.src;
    frameState = '';
    frameAt = Date.now();
    band.insertBefore(f, band.firstChild);
    band.querySelectorAll('[data-ad-tag]').forEach(function (t) { t.style.bottom = (gap + 4) + 'px'; });
    if (!DEV) report(f, m.slot);
  }
  // 広告の枠へフォーカスが移ったら1回だけクリックと数える
  function onAdClick(f, send) {
    function blur() {
      if (f.isConnected && document.activeElement !== f) return;
      removeEventListener('blur', blur);
      if (f.isConnected) send();
    }
    addEventListener('blur', blur);
  }
  // 記録の送り先は共通部品 poi-a8-footer.js の帯と同じ。DEV は送らない。
  function report(f, slot) {
    var token = null;
    fetch('/portal/api/v1/ads/footer-impression', { method: 'POST', credentials: 'include' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { token = d && typeof d.token === 'string' ? d.token : null; }).catch(function () {});
    onAdClick(f, function () {
      fetch('/portal/api/v1/ads/footer-click', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true, credentials: 'include',
        body: JSON.stringify({ impression_token: token, slot_id: slot, page_path: location.pathname }) }).catch(function () {});
    });
  }
  function tag(el, side, extra) {
    el.setAttribute('style', 'position:absolute;bottom:4px;' + side + ':14px;padding:1px 4px;font-size:12px;line-height:18px;color:rgba(255,255,255,.85);background:rgba(0,0,0,.45);border-radius:2px;z-index:2;' + extra);
    el.setAttribute('data-ad-tag', '');
    band.appendChild(el);
  }
  function show() {
    try {
      if (!document.body) return;
      // 共通部品の広告設定が止まっている時は出さない（広告を一括で止める操作に従う）
      var cfg = window.POI_AD_CONFIG;
      // ゲーム専用の古い設定（TemplateData/poi-a8-footer.js・provider 無し）は別の広告の設定なので見ない
      if (cfg && cfg.provider === 'adgen' && !cfg.enabled) return;
      if (!band) {
        band = document.createElement('div');
        band.id = 'poi-adgen-band';
        band.setAttribute('style', 'position:fixed;width:' + W + 'px;z-index:2147483000;background:transparent;display:none;overflow:hidden');
        var a = document.createElement('a');
        a.href = 'https://hp.poicasi.co.jp/privacy.html';
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = 'プライバシー';
        tag(a, 'left', 'text-decoration:none');
        var p = document.createElement('span');
        p.textContent = 'PR';
        tag(p, 'right', 'pointer-events:none');
        document.body.appendChild(band);
        addEventListener('resize', layout);
        setInterval(yieldToSheet, 150);
        addEventListener('orientationchange', layout);
        if (window.visualViewport) visualViewport.addEventListener('resize', layout);
      }
      band.style.display = 'block';
      layout();
    } catch (e) { console.warn('[AdgenBand250] show failed', e); }
  }
  function hide() { if (band) band.style.display = 'none'; if (last) { last = ''; changed(); } }

  // ---- 広告が見えるまでゲームを始めない ----
  // [社長確定] 2026-12-16「広告が表示されない状態でゲームが開始されない様にしたい」「①遊ばせるでOK」（1日3回押して広告が消えた人は広告なしで始める）
  // ゲーム側（C#）が START の後・参加確定の前に gate() を呼び、gateState() が 1 になったら始める。10秒出なければ広告なしで始める。2（部品を出せない時）なら何も減らさずタイトルへ戻す。
  var LIMIT_MS = 10000;  // 見えている時間で数えてこれだけ待っても出なければ広告なしで始める
  var RELOAD_MS = 10000; // 広告の読み込みすら始まらない時に枠を読み直す間隔（guard.js の時間切れ8秒より長く）
  var EMPTY_MS = 8000;   // 読み込みは始まったのに広告が見えない時、次の広告を頼むまでの時間（最後の1回は残り時間いっぱい待つ）
  var spare = false, note = null;
  var frameState = '', frameAt = 0, gateResult = 0, timer = 0, cover = null;
  var passed = false; // ページを開いてから1度でも始められたら true。以後は広告の有無でゲームを止めない
  addEventListener('message', function (e) {
    var f = band && band.querySelector('iframe');
    if (!f || e.source !== f.contentWindow || !e.data || typeof e.data.poiAdFrame !== 'string') return;
    frameState = e.data.poiAdFrame;
  });
  function adsStopped() {
    var cfg = window.POI_AD_CONFIG;
    return !!(cfg && cfg.provider === 'adgen' && !cfg.enabled);
  }
  function reload() {
    var f = band && band.querySelector('iframe');
    if (!f) return;
    frameState = '';
    frameAt = Date.now();
    f.src = ad().src + '&r=' + frameAt.toString(36);
  }
  function drawCover(failed, waited) {
    if (!cover) {
      cover = document.createElement('div');
      cover.id = 'poi-ad-gate';
      cover.setAttribute('role', 'status');
      cover.setAttribute('style', 'position:fixed;left:0;right:0;bottom:0;z-index:2147482990;background:#0b2545;color:#fff;box-sizing:border-box;padding:24px 24px 0;text-align:center;font:700 18px/1.7 -apple-system,BlinkMacSystemFont,"Hiragino Kaku Gothic ProN","Yu Gothic",sans-serif');
      document.body.appendChild(cover);
    }
    if (cover.dataset.failed !== String(failed)) {
      cover.dataset.failed = String(failed);
      cover.textContent = '';
      var t = document.createElement('div');
      t.textContent = failed ? '広告を表示できませんでした' : 'ゲームの準備をしています…';
      cover.appendChild(t);
      if (!failed) { // 広告が出ない人にも、待てば始まることと残り秒数を見せる
        var s = document.createElement('div');
        s.className = 'poi-ad-gate-left';
        s.style.cssText = 'font-size:15px;font-weight:400;margin-top:8px';
        cover.appendChild(s);
      }
      if (failed) {
        var d = document.createElement('div');
        d.style.cssText = 'font-size:15px;font-weight:400;margin:12px 0 20px';
        d.textContent = '広告が表示されないとゲームを始められません。電波の良い場所でもう一度お試しください。広告を消すアプリを使っている時はオフにしてください。参加に使う分は減っていません。';
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = 'タイトルへ戻る';
        b.style.cssText = 'font:inherit;color:#0b2545;background:#ffd447;border:0;border-radius:24px;padding:10px 32px;min-height:48px';
        b.onclick = gateClose;
        cover.appendChild(d);
        cover.appendChild(b);
      }
    }
    var left = !failed && cover.querySelector('.poi-ad-gate-left');
    if (left) {
      var msg = '広告が表示されない場合は、自動で始まります（あと' + Math.max(1, Math.ceil((LIMIT_MS - (waited || 0)) / 1000)) + '秒）';
      if (left.textContent !== msg) left.textContent = msg;
    }
    var head = Math.max(0, headerBottom());
    cover.style.top = head + 'px';
    var below = failed || !band ? 40 : Math.max(0, band.getBoundingClientRect().bottom - head);
    cover.style.paddingTop = (below + 24) + 'px';
    cover.style.display = 'block';
  }
  // 始められたか・始められなかったかを残す。会員の情報は送らない。枠ページへの読み込みとして通信記録に残るだけで、失敗してもゲームには影響しない
  function log(result) {
    if (!note) return;
    var n = note;
    note = null;
    try {
      fetch(LOG + '?gate=' + result + '&game=' + GAME + '&slot=' + ad().slot + '&state=' + (frameState || 'none') + '&asked=' + n.asked + '&ms=' + Math.round(n.waited) + '&t=' + Date.now().toString(36),
        { mode: 'no-cors', credentials: 'omit', cache: 'no-store', keepalive: true }).catch(function () {});
    } catch (e) {}
  }
  addEventListener('pagehide', function () { if (timer) log('left'); });
  function finish(result, why) {
    log(why || (result === 1 ? 'ok' : 'ng'));
    clearInterval(timer);
    timer = 0;
    gateResult = result;
    if (result === 1) passed = true;
    if (result === 2) { hide(); drawCover(true); }
  }
  // 2回目以降: 広告がまだ出ていなければ、遊びを止めずに裏で読み直す（前の読み込みから10秒以上たった時だけ）
  function retryBehind() {
    if (!band || frameState === 'shown' || frameState === 'capped' || Date.now() - frameAt < RELOAD_MS) return;
    if (spare) { spare = false; mount(); }
    else if (mode === 'tall' && frameState === 'started') { spare = true; mount(); }
    else reload();
  }
  function gate() {
    clearInterval(timer);
    gateResult = 0;
    if (adsStopped()) { gateResult = 1; return; }
    show();
    // [社長確定] 2026-12-24「あくまで最初の広告が出るまでの制御とし、1回転ごとに止まる様な仕組みにはしないで」
    if (passed) { gateResult = 1; retryBehind(); return; }
    if (!band) { gateResult = 2; return; }
    if (frameState !== 'shown' && Date.now() - frameAt > 1000) { if (spare) { spare = false; mount(); } else reload(); } // 前回出なかった広告を待ち続けない
    var waited = 0, last = Date.now(), seen = frameState, since = 0;
    note = { asked: 1, waited: 0 };
    drawCover(false, waited);
    function tick() {
      var now = Date.now();
      waited += Math.min(now - last, 500); // 別の画面へ移っていた間は数えない
      last = now;
      if (note) note.waited = waited;
      if (frameState !== seen) { seen = frameState; since = waited; }
      layout();
      drawCover(false, waited);
      if (frameState === 'shown' || frameState === 'capped') return finish(1);
      // [社長確定] 2026-12-17: 広告が出ない時は広告なしで始める（広告が来ない人が遊べなくなったため）
      // [社長確定] 2026-12-18「待ち時間を10秒にして、残り秒数を画面に出して」
      if (waited >= LIMIT_MS) return finish(1, 'noad');
      if (!frameState && now - frameAt >= RELOAD_MS) reload();
      // 読み込みは始まったのに広告が返らない: 大きい枠なら 320x100 に切り替え、それでも出なければもう1回だけ頼む
      if (frameState === 'started' && seen === 'started' && waited - since >= EMPTY_MS && note && note.asked < 3) {
        note.asked++;
        if (mode === 'tall' && !spare) { spare = true; mount(); } else reload();
        seen = '';
        since = waited;
      }
    }
    timer = setInterval(tick, 100);
  }
  function gateState() { return gateResult; }
  function gateClose() {
    clearInterval(timer);
    if (timer) log('left');
    timer = 0;
    if (cover) cover.style.display = 'none';
  }
  window.poiAdgenBand = { show: show, hide: hide, reserve: reserve, info: info, refBottom: refBottom, gate: gate, gateState: gateState, gateClose: gateClose };
})();
