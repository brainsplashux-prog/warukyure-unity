#!/usr/bin/env bash
# JEM わるきゅーれ(jem-warukyure) Unity WebGL 本番配信スクリプト（deploy_webgl.sh のS3_PREFIX違いコピー）
# 既存warukyure本番(game/warukyure)へは一切書き込まない。書き込み前に必ず
# patch_build_index.sh(JEMマーカー焼き込み)と deploy_guard.sh を通す。
# (ビルドマーカーがJEMでない、またはtargetがgame/jem-warukyure系でない場合はexit 1)
#
# 🛑規約:
#   - index.html は no-store 系（毎回取り直す）
#   - Build 成果物 / TemplateData / StreamingAssets は immutable
#   - Unity は固定ファイル名なので immutable は ?v=<version> 付与とセットでしか使わない
#     → 付与を grep で検証し、0件なら exit 1 でデプロイ中止
#       （TemplateData/style.css・ヘッダーAアイコンも対象。S3側に手で ?v= を足しても
#         次のビルドで退行するため、毎回ここで付け直す）
#   - 圧縮形式は自動判定（.br→br / .gz→gzip / .unityweb→エンコーディング無し / 無圧縮）
set -euo pipefail
trap 'exit 1' ERR

# --- デプロイ前ゲート（handoff §3-C 施策1 / 正本 incident-recovery-and-maintenance.md §9）---
# 「戻せる版が無い」「キャッシュが焼き付く」状態で出させないための機械ゲート。
# リリース宣言済みサービスは NG で exit 1 する。SKIP_PREFLIGHT=1 で明示的に飛ばせる。
# jem-warukyure は services/preflight 未登録のため preflight_master.sh は通さない。
# (元WARU用preflightを通すとサービス名不一致で常にNGになる。代わりに deploy_guard.sh が
#  JEMビルドマーカーとprefixの整合を機械的に保証する)

REGION="ap-northeast-1"
BUCKET="poicasi-lp"
# 2026-09-04: ベータ第2波の掲出URL正本(poicasi-platform/config/beta-lineup.json)に合わせ既定を本番 game/warukyure へ。
# dev配信は WARUKYURE_S3_PREFIX=game/warukyure-dev ./deploy_webgl.sh で明示指定する。
# 2026-09-10 社長裁定「俺の認識は /game/warukyure/」: 配信先は下の2つ以外を許可しない。
S3_PREFIX="${JEM_WARUKYURE_S3_PREFIX:-game/jem-warukyure}"
# TARGET_ENV=dev の時は確認用のDEV面へ出す（配信先の一覧に載るよう、置き場をそのまま書く）。
if [ "${TARGET_ENV:-prod}" = "dev" ]; then
  S3_PREFIX="game/jem-warukyure-dev"
fi
case "$S3_PREFIX" in
  game/jem-warukyure|game/jem-warukyure-dev) ;;
  *) echo "Error: 配信先 '$S3_PREFIX' は許可されていない（game/jem-warukyure か game/jem-warukyure-dev のみ）" >&2; exit 1 ;;
esac
DISTRIBUTION_ID="E3L7ISRXI1446E"
BUILD_DIR="$(cd "$(dirname "$0")" && pwd)/Builds/WebGL-jem"
CC_HTML="no-cache, no-store, must-revalidate"
CC_ASSET="public, max-age=31536000, immutable"
REPO_ROOT="$(cd "$(dirname "$0")" && pwd)"
S3_ROOT="s3://${BUCKET}/${S3_PREFIX}"
DIST_URL="https://lp.poicasi.co.jp/${S3_PREFIX}/"

# --html-only: index.html だけを配信する（Build/*.data・wasm・framework.js・loader.js、
#   TemplateData/、StreamingAssets/、_archive/ へは一切書き込まない）。
#   バージョンは本番配信中の index.html から ?v= を抽出して使う（第1引数で明示指定も可）。
#   生成した index.html のアセット参照URL（?v=含む）が本番配信中のものと完全一致しなければ
#   exit 1 で中止する。CloudFront invalidation は /<prefix>/ と /<prefix>/index.html のみ。
# --dry-run: aws コマンドを一切実行せず、実行予定の内容を [dry-run] 付きで表示するだけ。
#   本番検証用（社長への実行報告に使う）。
HTML_ONLY=0
DRY_RUN=0
VERSION=""
for arg in "$@"; do
  case "$arg" in
    --html-only) HTML_ONLY=1 ;;
    --dry-run) DRY_RUN=1 ;;
    *) [[ -z "$VERSION" ]] && VERSION="$arg" ;;
  esac
done

LIVE_HTML=""
if [[ "${HTML_ONLY}" -eq 1 ]]; then
  for i in 1 2 3; do
    LIVE_HTML="$(curl -sfL --max-time 15 "${DIST_URL}index.html" 2>/dev/null || true)"
    [[ -n "${LIVE_HTML}" ]] && break
    sleep 2
  done
  if [[ -z "${LIVE_HTML}" ]]; then
    echo "Error: --html-only は本番配信中の index.html が取得できないと実行できない（バージョン照合用）" >&2
    exit 1
  fi
fi

if [[ -z "$VERSION" ]]; then
  if [[ "${HTML_ONLY}" -eq 1 ]]; then
    VERSION="$(printf '%s' "${LIVE_HTML}" | grep -oE '\?v=[A-Za-z0-9_.~:-]+' | head -1 | sed 's/^?v=//')"
    if [[ -z "${VERSION}" ]]; then
      echo "Error: 本番 index.html から ?v= バージョンを抽出できなかった" >&2
      exit 1
    fi
    echo "== --html-only: 本番配信中バージョンに合わせる version=${VERSION}"
  else
    SHORT="$(git -C "$REPO_ROOT" rev-parse --short HEAD 2>/dev/null)" || { echo "Error: git short hash を取得できない。" >&2; exit 1; }
    VERSION="${SHORT}-$(date -u +%Y%m%dT%H%MZ)"
  fi
fi
[[ "$VERSION" =~ ^[A-Za-z0-9_.~:-]+$ ]] || { echo "Error: unsafe version: $VERSION" >&2; exit 1; }

# Build ステージング: Builder の出力先 (~/Desktop/warukyure/client-jem、JEM専用) から Builds/WebGL-jem へコピー。
# 元WARUの client/ 出力・Builds/WebGL ステージングは一切触らない。
# 削除操作は一切行わない。--html-only 時はコピーしない（既存の Builds/WebGL/index.html をそのまま使う。
# コピーすると Unity 生の出力で上書きされ、HTML だけの変更が消えてしまうため）。
if [[ "${HTML_ONLY}" -eq 0 ]]; then
  CLIENT_DIR="$HOME/Desktop/warukyure/client-jem"
  [ -d "$CLIENT_DIR" ] || { echo "Error: $CLIENT_DIR が無い。先に Unity WebGL ビルドを行うこと。" >&2; exit 1; }
  echo "== copy client build from $CLIENT_DIR to $BUILD_DIR =="
  mkdir -p "$BUILD_DIR"
  cp -R "$CLIENT_DIR/." "$BUILD_DIR/"
fi

# JEM/通常ビルド取り違えガード + index.htmlへのJEMマーカー焼き込み(dry-runでも必ず通す)。
# 順序: stamp_build_marker.sh(ビルド後手動)済みの Builds/.build-marker を guard が検査し、
# patch_build_index.sh が Builds/WebGL-jem/index.html をJEM向け(title/meta/POI_GAME_ID)に書き換える。
REPO_ROOT_GUARD="$(cd "$(dirname "$0")" && pwd)"
"$REPO_ROOT_GUARD/deploy_guard.sh" "$S3_PREFIX"
"$REPO_ROOT_GUARD/patch_build_index.sh"

[ -d "$BUILD_DIR/Build" ] || { echo "Error: $BUILD_DIR/Build が無い。先に Unity WebGL ビルドを行うこと。" >&2; exit 1; }
[ -f "$BUILD_DIR/index.html" ] || { echo "Error: $BUILD_DIR/index.html が無い。" >&2; exit 1; }

# 1. loader から成果物の basename を確定（WebGL / client 等、プロジェクトで異なる）
LOADER="$(ls "$BUILD_DIR/Build/"*.loader.js 2>/dev/null | head -1)"
[ -n "$LOADER" ] || { echo "Error: Build/*.loader.js が無い。" >&2; exit 1; }
NAME="$(basename "$LOADER" .loader.js)"

# 2. 圧縮形式を自動判定
if   [ -f "$BUILD_DIR/Build/$NAME.wasm.br" ];       then EXT=".br";       ENCODING="br"
elif [ -f "$BUILD_DIR/Build/$NAME.wasm.gz" ];       then EXT=".gz";       ENCODING="gzip"
elif [ -f "$BUILD_DIR/Build/$NAME.wasm.unityweb" ]; then EXT=".unityweb"; ENCODING=""
elif [ -f "$BUILD_DIR/Build/$NAME.wasm" ];          then EXT="";          ENCODING=""
else echo "Error: Build/$NAME.wasm* が無い。" >&2; exit 1; fi
echo "== JEM わるきゅーれ deploy  name=$NAME  ext=${EXT:-none}  version=$VERSION"

# 3. index.html に ?v=$VERSION を打ち込む（既存の ?v= は付け替え＝多重付与しない）
echo "== index.html (?v=$VERSION を付与) =="
TMP_HTML="$(mktemp "$REPO_ROOT/Builds/.tmp-mktemp/jem-warukyure-deploy-index.XXXXXX")"
python3 - "$BUILD_DIR/index.html" "$TMP_HTML" "$VERSION" "$NAME" "$EXT" <<'PY'
import re, sys
src, dst, ver, name, ext = sys.argv[1:]
text = open(src, encoding="utf-8").read()
def fail(msg): print("!! " + msg, file=sys.stderr); raise SystemExit(1)
def local(url): return bool(url.strip()) and not re.match(r"^(?:[a-z][a-z0-9+.-]*:|//|#)", url.strip(), re.I)
def versioned(url):
    base, mark, frag = url.partition("#"); base = base.split("?", 1)[0]
    return base + "?v=" + ver + (mark + frag if mark else "")
text = text.replace("__BUILD_VERSION__", ver).replace("__BUILD_ID__", ver)
text = re.sub(r"var\s+(buildVer|buildQ|cb)\s*=\s*[^;]*;", lambda m: f'var {m.group(1)} = "?v={ver}";', text)
text = re.sub(r"buildUrl\s*\+\s*([\"'])(/[^\"']+)\1(?:\s*\+\s*[A-Za-z_$][\w$]*)?", lambda m: repr(versioned("Build" + m.group(2))), text)
text = re.sub(r"([\"'])((?:\.?\.?/)?(?:Build|TemplateData|StreamingAssets)/[^\"']+)\1", lambda m: m.group(1) + versioned(m.group(2)) + m.group(1), text)
tags = re.compile(r"<(script|link|img)\b[^>]*>", re.I | re.S); attrs = re.compile(r"\b(src|href)\s*=\s*([\"'])(.*?)\2", re.I | re.S)
def edit_tag(tm):
    wanted = "src" if tm.group(1).lower() in ("script", "img") else "href"
    return attrs.sub(lambda am: f'{am.group(1)}={am.group(2)}{versioned(am.group(3))}{am.group(2)}' if am.group(1).lower() == wanted and local(am.group(3)) else am.group(0), tm.group(0))
text = tags.sub(edit_tag, text)
count = 0
for tm in tags.finditer(text):
    wanted = "src" if tm.group(1).lower() in ("script", "img") else "href"
    for am in attrs.finditer(tm.group(0)):
        if am.group(1).lower() == wanted and local(am.group(3)):
            count += 1
            if am.group(3).partition("#")[0].partition("?")[2] != "v=" + ver: fail("未付与または異なる版: " + am.group(3))
expected = [f"Build/{name}.loader.js?v={ver}", f"Build/{name}.data{ext}?v={ver}", f"Build/{name}.framework.js{ext}?v={ver}", f"Build/{name}.wasm{ext}?v={ver}"]
if count == 0: fail("ローカル script/link/img URL が0件")
for url in expected:
    if url not in text: fail("成果物URLが無い: " + url)
artifact = re.compile(rf"Build/{re.escape(name)}\.(?:loader\.js|data|framework\.js|wasm)(?:\.(?:br|gz|unityweb))?(?:\?[^\"'\s<]*)?")
for url in artifact.findall(text):
    if url.partition("?")[2] != "v=" + ver: fail("未付与または異なる成果物URL: " + url)
open(dst, "w", encoding="utf-8").write(text)
print(f"LOCAL_VERIFY=PASS local_assets={count} build_assets=4 version={ver}")
PY

if [[ "${HTML_ONLY}" -eq 1 ]]; then
  echo "== --html-only: 本番配信中の index.html とアセット参照URLの完全一致を検証 =="
  MISMATCH=0
  for f in "Build/$NAME.loader.js" "Build/$NAME.data$EXT" "Build/$NAME.framework.js$EXT" "Build/$NAME.wasm$EXT" \
           "TemplateData/favicon.ico" "TemplateData/style.css"; do
    NEEDLE="${f}?v=${VERSION}"
    if ! grep -qF "$NEEDLE" "$TMP_HTML"; then
      echo "!! 生成した index.html に $NEEDLE が無い" >&2
      MISMATCH=$((MISMATCH + 1))
    fi
    if ! grep -qF "$NEEDLE" <<< "$LIVE_HTML"; then
      echo "!! 本番配信中の index.html に $NEEDLE が無い（想定versionと本番が食い違う）" >&2
      MISMATCH=$((MISMATCH + 1))
    fi
  done
  if [[ "$MISMATCH" -gt 0 ]]; then
    echo "!! --html-only: アセット参照URLが本番と一致しない。中止する。" >&2
    exit 1
  fi
  echo "   OK: 全アセット参照URLが本番配信中の index.html と一致（version=${VERSION}）"
fi

put() { # put <localfile> <s3key> <content-type>
  local extra=()
  [ -n "$ENCODING" ] && extra+=(--content-encoding "$ENCODING")
  if [[ "${DRY_RUN}" -eq 1 ]]; then
    echo "[dry-run] aws s3 cp \"$1\" \"$S3_ROOT/$2\" --region ${REGION} --content-type \"$3\" --cache-control \"${CC_ASSET}\" ${extra[@]+"${extra[@]}"}"
  else
    aws s3 cp "$1" "$S3_ROOT/$2" --region "$REGION" \
      --content-type "$3" --cache-control "$CC_ASSET" ${extra[@]+"${extra[@]}"}
  fi
}

if [[ "${HTML_ONLY}" -eq 0 ]]; then
  echo "== Build/ =="
  put "$BUILD_DIR/Build/$NAME.data$EXT"         "Build/$NAME.data$EXT"         application/octet-stream
  put "$BUILD_DIR/Build/$NAME.wasm$EXT"         "Build/$NAME.wasm$EXT"         application/wasm
  put "$BUILD_DIR/Build/$NAME.framework.js$EXT" "Build/$NAME.framework.js$EXT" application/javascript
  if [[ "${DRY_RUN}" -eq 1 ]]; then
    echo "[dry-run] aws s3 cp \"$BUILD_DIR/Build/$NAME.loader.js\" \"$S3_ROOT/Build/$NAME.loader.js\" --region ${REGION} --content-type application/javascript --cache-control \"${CC_ASSET}\""
  else
    aws s3 cp "$BUILD_DIR/Build/$NAME.loader.js" "$S3_ROOT/Build/$NAME.loader.js" --region "$REGION" \
      --content-type application/javascript --cache-control "$CC_ASSET"
  fi
  if [ -d "$BUILD_DIR/TemplateData" ]; then
    if [[ "${DRY_RUN}" -eq 1 ]]; then
      echo "[dry-run] aws s3 sync \"$BUILD_DIR/TemplateData/\" \"$S3_ROOT/TemplateData/\" --region ${REGION} --no-progress --cache-control \"${CC_ASSET}\""
    else
      aws s3 sync "$BUILD_DIR/TemplateData/" "$S3_ROOT/TemplateData/" --region "$REGION" --no-progress --cache-control "$CC_ASSET"
    fi
  fi
  if [ -d "$BUILD_DIR/StreamingAssets" ]; then
    if [[ "${DRY_RUN}" -eq 1 ]]; then
      echo "[dry-run] aws s3 sync \"$BUILD_DIR/StreamingAssets/\" \"$S3_ROOT/StreamingAssets/\" --region ${REGION} --no-progress --cache-control \"${CC_ASSET}\""
    else
      aws s3 sync "$BUILD_DIR/StreamingAssets/" "$S3_ROOT/StreamingAssets/" --region "$REGION" --no-progress --cache-control "$CC_ASSET"
    fi
  fi
else
  echo "== --html-only: Build/・TemplateData/・StreamingAssets/ のアップロードをスキップ =="
fi
if [[ "${DRY_RUN}" -eq 1 ]]; then
  echo "[dry-run] aws s3 cp \"$TMP_HTML\" \"$S3_ROOT/index.html\" --region ${REGION} --content-type \"text/html; charset=utf-8\" --cache-control \"${CC_HTML}\""
else
  aws s3 cp "$TMP_HTML" "$S3_ROOT/index.html" --region "$REGION" \
    --content-type "text/html; charset=utf-8" --cache-control "$CC_HTML"
fi

# 版アーカイブ: 事故時に poi-rollback で戻せるようにする。
# 正本: ~/.claude/manuals/incident-recovery-and-maintenance.md / 参照: poi-rollback jem-warukyure --list
if [[ "${HTML_ONLY}" -eq 0 ]]; then
  echo "== 版アーカイブ (_archive/$VERSION) =="
  if [[ "${DRY_RUN}" -eq 1 ]]; then
    echo "[dry-run] aws s3 sync \"$S3_ROOT/\" \"$S3_ROOT/_archive/$VERSION/\" --region ${REGION} --no-progress --exclude \"_archive/*\""
  else
    aws s3 sync "$S3_ROOT/" "$S3_ROOT/_archive/$VERSION/" --region "$REGION" --no-progress \
      --exclude "_archive/*"
  fi
else
  echo "== --html-only: archive をスキップ =="
fi

echo "== CloudFront invalidation =="
if [[ "${DRY_RUN}" -eq 1 ]]; then
  if [[ "${HTML_ONLY}" -eq 1 ]]; then
    echo "[dry-run] aws cloudfront create-invalidation --distribution-id ${DISTRIBUTION_ID} --paths \"/${S3_PREFIX}/\" \"/${S3_PREFIX}/index.html\" --region ${REGION}"
  else
    echo "[dry-run] aws cloudfront create-invalidation --distribution-id ${DISTRIBUTION_ID} --paths \"/${S3_PREFIX}/*\" --region ${REGION}"
  fi
  echo "[dry-run] skip invalidation wait"
  echo "[dry-run] skip remote verification"
  echo "DONE(dry-run): ${DIST_URL}  (v${VERSION})"
  exit 0
fi
if [[ "${HTML_ONLY}" -eq 1 ]]; then
  INVALIDATION_ID="$(aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" \
    --paths "/${S3_PREFIX}/" "/${S3_PREFIX}/index.html" --region "$REGION" --query 'Invalidation.Id' --output text)"
else
  INVALIDATION_ID="$(aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" \
    --paths "/${S3_PREFIX}/*" --region "$REGION" --query 'Invalidation.Id' --output text)"
fi
[[ -n "$INVALIDATION_ID" && "$INVALIDATION_ID" != "None" ]] || { echo "Error: invalidation ID が無い。" >&2; exit 1; }
aws cloudfront wait invalidation-completed --distribution-id "$DISTRIBUTION_ID" --id "$INVALIDATION_ID" --region "$REGION"

REMOTE_HTML="$(mktemp "$REPO_ROOT/Builds/.tmp-mktemp/jem-warukyure-deployed-index.XXXXXX")"
if [[ -n "${JEM_WARUKYURE_DEV_AUTH_FILE:-}" ]]; then
  AUTH_ID="$(grep '^id=' "$JEM_WARUKYURE_DEV_AUTH_FILE" | head -1 | cut -d= -f2-)"
  AUTH_PW="$(grep '^pass=' "$JEM_WARUKYURE_DEV_AUTH_FILE" | head -1 | cut -d= -f2-)"
  [[ -n "$AUTH_ID" && -n "$AUTH_PW" ]] || { echo "Error: 資格情報ファイルに id=/pass= が無い: $JEM_WARUKYURE_DEV_AUTH_FILE" >&2; exit 1; }
  AUTH_ID_ESC="$(printf '%s' "$AUTH_ID" | sed 's/[\\"]/\\&/g')"
  AUTH_PW_ESC="$(printf '%s' "$AUTH_PW" | sed 's/[\\"]/\\&/g')"
  curl -fsSL --max-time 30 --config <(printf 'user = "%s:%s"\n' "$AUTH_ID_ESC" "$AUTH_PW_ESC") "${DIST_URL}index.html?v=${VERSION}" -o "$REMOTE_HTML"
else
  curl -fsSL --max-time 30 "${DIST_URL}index.html?v=${VERSION}" -o "$REMOTE_HTML"
fi
python3 - "$REMOTE_HTML" "$VERSION" "$NAME" "$EXT" <<'PY'
import re, sys
path, ver, name, ext = sys.argv[1:]; text = open(path, encoding="utf-8").read()
def fail(msg): print("!! " + msg, file=sys.stderr); raise SystemExit(1)
def local(url): return bool(url.strip()) and not re.match(r"^(?:[a-z][a-z0-9+.-]*:|//|#)", url.strip(), re.I)
tags = re.compile(r"<(script|link|img)\b[^>]*>", re.I | re.S); attrs = re.compile(r"\b(src|href)\s*=\s*([\"'])(.*?)\2", re.I | re.S); count = 0
for tm in tags.finditer(text):
    wanted = "src" if tm.group(1).lower() in ("script", "img") else "href"
    for am in attrs.finditer(tm.group(0)):
        if am.group(1).lower() == wanted and local(am.group(3)):
            count += 1
            if am.group(3).partition("#")[0].partition("?")[2] != "v=" + ver: fail("本番HTMLの未付与または異なる版: " + am.group(3))
expected = [f"Build/{name}.loader.js?v={ver}", f"Build/{name}.data{ext}?v={ver}", f"Build/{name}.framework.js{ext}?v={ver}", f"Build/{name}.wasm{ext}?v={ver}"]
if count == 0: fail("本番HTMLのローカル URL が0件")
for url in expected:
    if url not in text: fail("本番HTMLの成果物URLが無い: " + url)
artifact = re.compile(rf"Build/{re.escape(name)}\.(?:loader\.js|data|framework\.js|wasm)(?:\.(?:br|gz|unityweb))?(?:\?[^\"'\s<]*)?")
for url in artifact.findall(text):
    if url.partition("?")[2] != "v=" + ver: fail("本番HTMLの未付与または異なる成果物URL: " + url)
print(f"REMOTE_VERIFY=PASS local_assets={count} build_assets=4 version={ver}")
PY

echo "DONE: ${DIST_URL}  (v$VERSION)"
