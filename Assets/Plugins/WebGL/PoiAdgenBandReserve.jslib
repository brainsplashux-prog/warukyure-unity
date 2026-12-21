/* 320x250 の広告を出している間だけ、ゲームが空ける高さ（canvas の高さに対する割合）を返す。
   部品が無い時・共通部品の320x100の時は 0 ＝今の配置のまま。決めているのは TemplateData/AdgenBand250.js。 */
mergeInto(LibraryManager.library, {
  PoiAdgenBandReserveFraction: function () {
    try {
      var b = window.poiAdgenBand;
      var v = b && typeof b.reserve === 'function' ? b.reserve() : 0;
      return isFinite(v) && v > 0 && v < 1 ? v : 0;
    } catch (e) { return 0; }
  }
});
