// PoiAdgenBand.cs — 正本
// 2026-12-03 社長「案Bで始めて」: ADVIRTUA無期限停止のため、ADVIRTUAが居た位置
// （ゲーム画面の上部）へアドジェネ 320x50 バナーを出す共通口。
//
// 対になる JS 側の正本: unity-shared/PoiAdgenBand/PoiAdgenBand.jslib
// 表示側の正本: poicasi-platform web/portal/poi-a8-footer.js の window.poiAdgenBand
// 全Unityゲームへ同一内容をコピーして使う（Assets/Plugins/WebGL/ 配下など、
// 各プロジェクトの WebGL プラグイン配置ルールに合わせる）。
//
// Show を連続で呼んでもブラウザへは1回分だけ送る（内部で表示状態を持つ）。

using System;
using System.Runtime.InteropServices;
using UnityEngine;

namespace Poicasi.Ads
{
    public static class PoiAdgenBand
    {
#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")]
        private static extern void PoiAdgenBandShow();
        [DllImport("__Internal")]
        private static extern void PoiAdgenBandHide();
#endif

        private static bool shown;

        /// <summary>ゲーム画面上部（ADVIRTUAが居た位置）にアドジェネ帯を出す。</summary>
        public static void Show()
        {
            if (shown) return;
            shown = true;
#if UNITY_WEBGL && !UNITY_EDITOR
            try
            {
                PoiAdgenBandShow();
            }
            catch (Exception e)
            {
                Debug.LogWarning("[PoiAdgenBand] show failed: " + e.Message);
            }
#endif
        }

        /// <summary>帯を隠す（iframe自体は残る）。</summary>
        public static void Hide()
        {
            if (!shown) return;
            shown = false;
#if UNITY_WEBGL && !UNITY_EDITOR
            try
            {
                PoiAdgenBandHide();
            }
            catch (Exception e)
            {
                Debug.LogWarning("[PoiAdgenBand] hide failed: " + e.Message);
            }
#endif
        }
    }
}
