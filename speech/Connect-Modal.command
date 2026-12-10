#!/bin/bash
set -eu
umask 077
cd "$(dirname "$0")"
work="$HOME/.congolingo-speech"
mkdir -p "$work"
export MODAL_CONFIG_PATH="$work/modal.toml"
# Modal's 2026.10 builder needs a newer client than macOS Python 3.9 supports.
# Keep the old environment and the existing workspace credentials intact.
export UV_PYTHON_INSTALL_DIR="$work/python" UV_CACHE_DIR="$work/cache"
export UV_PYTHON_BIN_DIR="$work/bin" PYTHONDONTWRITEBYTECODE=1
uv="$work/uvtool/bin/uv"
python="$work/modal-env/bin/python"
if [ ! -x "$uv" ]; then
  python3 -m pip install --disable-pip-version-check --no-cache-dir --target "$work/uvtool" 'uv==0.13.14'
fi
if [ ! -x "$python" ]; then
  "$uv" python install 3.11 --no-bin
  "$uv" venv --python 3.11 "$work/modal-env"
fi
"$uv" pip install --python "$python" 'modal==1.7.0'
"$python" -c 'import modal, modal_app; print("Modal", modal.__version__, "ready")'
if [ ! -s "$MODAL_CONFIG_PATH" ]; then
  "$python" -m modal token new --profile congolingo
fi
echo 'Check the selected workspace and free credits before deploying.'
echo 'Deploy builds the private service. GPU requests and storage can consume credits.'
while read -r -p 'Type deploy to continue, or press Return to cancel. ' choice; do
  case "$choice" in
    [Dd][Ee][Pp][Ll][Oo][Yy])
      MODAL_PROFILE=congolingo exec "$python" -m modal deploy modal_app.py ;;
    '') echo 'Deployment cancelled.'; exit 0 ;;
    *) echo 'Please type deploy or press Return to cancel.' ;;
  esac
done
