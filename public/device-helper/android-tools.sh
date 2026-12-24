#!/bin/bash
# Installs what is needed to build Android apps (JDK 17 + Android SDK) for YOUR user. Linux.
# Safe to run again. Uses sudo only for apt packages.
set -e
if [ "$(id -u)" = 0 ]; then echo "Run this as your normal user, not root."; exit 1; fi
SDK="$HOME/Android/Sdk"; ARCH="$(uname -m)"
sudo apt-get update -qq
sudo apt-get install -y -qq openjdk-17-jdk-headless unzip curl
if [ "$ARCH" = aarch64 ]; then sudo apt-get install -y -qq qemu-user libc6-amd64-cross || true; fi
mkdir -p "$SDK/cmdline-tools"
if [ ! -x "$SDK/cmdline-tools/latest/bin/sdkmanager" ]; then
  curl -fsSL -o /tmp/cmdtools.zip https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
  rm -rf "$SDK/cmdline-tools/latest" /tmp/ct && mkdir /tmp/ct && unzip -q /tmp/cmdtools.zip -d /tmp/ct
  mv /tmp/ct/cmdline-tools "$SDK/cmdline-tools/latest"
fi
yes | "$SDK/cmdline-tools/latest/bin/sdkmanager" --licenses >/dev/null 2>&1 || true
"$SDK/cmdline-tools/latest/bin/sdkmanager" "platform-tools" "platforms;android-34" "build-tools;34.0.0"
if ! grep -q ANDROID_HOME "$HOME/.profile" 2>/dev/null; then echo "export ANDROID_HOME=\"$SDK\"" >> "$HOME/.profile"; fi
if [ "$ARCH" = aarch64 ]; then
  # Google's aapt2 is x86 only. Run it through qemu so Gradle works on an ARM Pi (slow but works).
  A="$SDK/build-tools/34.0.0"
  if [ -f "$A/aapt2" ] && [ ! -f "$A/aapt2-x86" ]; then
    mv "$A/aapt2" "$A/aapt2-x86"
    printf '#!/bin/sh\nexec qemu-x86_64 -L /usr/x86_64-linux-gnu "%s/aapt2-x86" "$@"\n' "$A" > "$A/aapt2"; chmod +x "$A/aapt2"
  fi
  mkdir -p "$HOME/.gradle"
  grep -q aapt2FromMavenOverride "$HOME/.gradle/gradle.properties" 2>/dev/null || echo "android.aapt2FromMavenOverride=$A/aapt2" >> "$HOME/.gradle/gradle.properties"
fi
echo "Android tools ready in $SDK"
java -version 2>&1 | head -1
