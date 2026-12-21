using System.Runtime.InteropServices;

namespace Poicasi.Ads
{
    /// <summary>広告が見えるまでゲームを始めない。[社長確定] 2026-12-16「広告が表示されない状態でゲームが開始されない様にしたい」</summary>
    public static class PoiAdGate
    {
        public const int Waiting = 0, Ready = 1, Failed = 2;
#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern void PoiAdGateBegin();
        [DllImport("__Internal")] static extern int PoiAdGateState();
        [DllImport("__Internal")] static extern void PoiAdGateClose();
        public static void Begin() { PoiAdGateBegin(); }
        public static int State() { return PoiAdGateState(); }
        public static void Close() { PoiAdGateClose(); }
#else
        public static int EditorState = Ready;
        public static void Begin() { }
        public static int State() { return EditorState; }
        public static void Close() { }
#endif
    }
}
