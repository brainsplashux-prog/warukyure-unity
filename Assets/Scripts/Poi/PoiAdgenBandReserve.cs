using System.Runtime.InteropServices;

namespace Poicasi.Ads
{
    /// <summary>320x250 の広告を出している間、ゲームが空ける高さ（canvas の高さに対する割合）。0 なら今の配置のまま。</summary>
    public static class PoiAdgenBandReserve
    {
#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern float PoiAdgenBandReserveFraction();
        public static float Fraction() { return PoiAdgenBandReserveFraction(); }
#else
        public static float EditorFraction;
        public static float Fraction() { return EditorFraction; }
#endif
    }
}
