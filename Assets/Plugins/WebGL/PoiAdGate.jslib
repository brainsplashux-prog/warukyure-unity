/* 広告が見えるまでゲームを始めないための橋。決めているのは TemplateData/AdgenBand250.js の gate。
   状態: 0=待っている 1=始めてよい 2=出なかった（案内は画面に出ている） 3=部品が無い */
mergeInto(LibraryManager.library, {
  PoiAdGateBegin: function () {
    try { window.poiAdgenBand.gate(); } catch (e) { console.warn('[PoiAdGate] begin failed', e); }
  },
  PoiAdGateState: function () {
    try { return window.poiAdgenBand.gateState(); } catch (e) { return 3; }
  },
  PoiAdGateClose: function () {
    try { window.poiAdgenBand.gateClose(); } catch (e) {}
  }
});
