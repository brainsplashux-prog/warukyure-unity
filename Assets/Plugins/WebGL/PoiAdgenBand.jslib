/* PoiAdgenBand.jslib — window.poiAdgenBand（web/portal/poi-a8-footer.js）への橋だけ。
 * 共通loaderが全ゲームへ注入する poi-a8-footer.js に show/hide がある。
 * 無い環境（旧配信物・ローカル単体起動等）では何もしない＝ゲームを止めない。
 * 各ゲームの Assets/Plugins/WebGL/ へこのファイルをそのまま置く。 */
mergeInto(LibraryManager.library, {
  PoiAdgenBandShow: function () {
    try {
      if (window.poiAdgenBand && typeof window.poiAdgenBand.show === "function") {
        window.poiAdgenBand.show();
      }
    } catch (e) {}
  },
  PoiAdgenBandHide: function () {
    try {
      if (window.poiAdgenBand && typeof window.poiAdgenBand.hide === "function") {
        window.poiAdgenBand.hide();
      }
    } catch (e) {}
  }
});
