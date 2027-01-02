#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
# SPDX-License-Identifier: Apache-2.0

# Installs FFmpeg with apt-get, unless the PATH has one with every encoder that
# a render and its published video need. apt-get can wait for a mirror without
# end, so an attempt that takes too long is stopped and made again.
set -euo pipefail

ATTEMPTS=3
LIMIT=300 # seconds per attempt; the download and the setup take about one minute

complete() {
  local encoders name
  encoders=$(ffmpeg -hide_banner -encoders 2> /dev/null) || return 1
  for name in libx264 libsvtav1 libopus; do
    grep -qw -- "$name" <<< "$encoders" || return 1
  done
}

if complete; then
  echo "FFmpeg is installed: $(command -v ffmpeg)"
  exit 0
fi

# A stopped attempt can leave packages that are not configured.
# shellcheck disable=SC2016 # expanded by the inner shell
install='
  export DEBIAN_FRONTEND=noninteractive
  apt="apt-get -qq -o Acquire::Retries=3 -o Acquire::http::Timeout=30 -o Acquire::https::Timeout=30 -o DPkg::Lock::Timeout=60"
  dpkg --configure -a && $apt update && $apt install -y --no-install-recommends ffmpeg
'
for ((i = 1; ; i++)); do
  status=0
  sudo timeout --kill-after=10 "$LIMIT" bash -c "$install" < /dev/null || status=$?
  [ "$status" -ne 0 ] || break
  # 124: stopped at the limit; 137: killed after it.
  case $status in
    124 | 137) why="stopped after $LIMIT seconds" ;;
    *) why="exit code $status" ;;
  esac
  if [ "$i" -ge "$ATTEMPTS" ]; then
    echo "::error::FFmpeg was not installed in $ATTEMPTS attempts (the last one: $why)"
    exit 1
  fi
  echo "::warning::attempt $i to install FFmpeg failed ($why); trying again"
  sleep 5
done

if ! complete; then
  echo "::error::$(command -v ffmpeg || echo ffmpeg) lacks libx264, libsvtav1 or libopus"
  exit 1
fi
