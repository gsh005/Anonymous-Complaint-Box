#!/usr/bin/env bash
# Downloads the offline Vosk speech models into data/models/ so the web app can do
# on-device speech-to-text (spec 8.4). The browser loads them from /models/ on YOUR server;
# audio never leaves the student's device. Kannada: no usable Vosk model exists, so the
# app offers typing for Kannada (as the spec requires) — nothing is sent to a cloud service.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p data/models
fetch () {  # $1 = lang code, $2 = model name
  [ -f "data/models/vosk-$1.tar.gz" ] && { echo "vosk-$1 already present"; return; }
  tmp=$(mktemp -d)
  curl -fL "https://alphacephei.com/vosk/models/$2.zip" -o "$tmp/m.zip"
  (cd "$tmp" && unzip -q m.zip && mv "$2" model && tar -czf model.tar.gz model)
  mv "$tmp/model.tar.gz" "data/models/vosk-$1.tar.gz"; rm -rf "$tmp"
  echo "installed vosk-$1"
}
fetch en vosk-model-small-en-us-0.15
fetch hi vosk-model-small-hi-0.22
echo "Restart the complaint server; the mic button appears for en and hi."
