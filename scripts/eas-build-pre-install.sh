#!/usr/bin/env bash
# Expo Build lifecycle hook: runs before `npm install` on every Expo Build
# (see "eas-build-pre-install" in package.json).
#
# Why: the Free plan's Android builder has 16 GB of RAM. Compiling Skia's
# React Native bindings needs up to 3.4 GB for one source file, and the
# builder runs several of those next to other libraries and the Gradle and
# Kotlin JVMs. Build 2f3216aa ran out of memory and the kernel killed the
# compiler. Swap lets a short spike slow the build down instead of failing it.
#
# It only runs on Expo's cloud Android builders, and every failure is
# reported and skipped, so it can never fail a build on its own.
set -u

if [[ "${EAS_BUILD_PLATFORM:-}" != "android" || "${EAS_BUILD_RUNNER:-}" != "eas-build" ]]; then
  exit 0
fi

SWAPFILE="/swapfile-pockethome"
SIZE_GB=10
MIN_DISK_LEFT_GB=20

say() { echo "[pre-install] $*"; }

if ! sudo -n true 2>/dev/null; then
  say "sudo is not available; building without extra swap."
  exit 0
fi

if sudo -n swapon --show=NAME --noheadings 2>/dev/null | grep -qx "$SWAPFILE"; then
  say "swap file already on."
  exit 0
fi

avail_gb="$(df -BG --output=avail / 2>/dev/null | tail -n 1 | tr -dc '0-9')"
if [[ -z "$avail_gb" || "$avail_gb" -lt $((SIZE_GB + MIN_DISK_LEFT_GB)) ]]; then
  say "only ${avail_gb:-unknown} GB free on disk; building without extra swap."
  exit 0
fi

make_swap() {
  # $1 is how to allocate the file: fallocate is instant; dd works on every file system.
  sudo -n rm -f "$SWAPFILE"
  if [[ "$1" == "fallocate" ]]; then
    sudo -n fallocate -l "${SIZE_GB}G" "$SWAPFILE" || return 1
  else
    sudo -n dd if=/dev/zero of="$SWAPFILE" bs=1M count=$((SIZE_GB * 1024)) status=none || return 1
  fi
  sudo -n chmod 600 "$SWAPFILE" &&
    sudo -n mkswap "$SWAPFILE" >/dev/null &&
    sudo -n swapon "$SWAPFILE"
}

if make_swap fallocate || make_swap dd; then
  say "added ${SIZE_GB} GB of swap at ${SWAPFILE}."
else
  sudo -n rm -f "$SWAPFILE"
  say "could not add swap; building without it."
fi

free -h 2>/dev/null || true
exit 0
