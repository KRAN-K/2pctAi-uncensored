---
name: android-apk-build
description: Build an Android app into an installable APK on GitHub and give the user a download link that works on any device.
---
## When to use
The user asks for an Android app or an APK, or wants a new build of one.

## Procedure
1. Make sure the user has a GitHub repo for it (they create empty repos by hand at github.com/new; ask for its name). Never create or delete repos yourself.
2. Write the Android project (Kotlin, Gradle, `./gradlew` wrapper) and commit it with the GitHub tools on a branch, then a pull request, or straight to main if the user says so.
3. Add this file as `.github/workflows/build-apk.yml` (exactly this text):

```yaml
name: Build APK

# Builds a debug-signed, directly installable APK of a Gradle Android project
# and publishes it as a GitHub Release, so it can be downloaded from any
# device (phone, laptop, TV box) with one link:
#   https://github.com/OWNER/REPO/releases/latest/download/app-debug.apk
# Starts on every push to main, or by hand (Actions tab, Run workflow).
on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: write

jobs:
  apk:
    runs-on: ubuntu-latest
    timeout-minutes: 45
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 17
      - uses: gradle/actions/setup-gradle@v4
      - run: chmod +x ./gradlew
      - run: ./gradlew assembleDebug --no-daemon
      - name: Publish the APK as a release
        env:
          GH_TOKEN: ${{ github.token }}
        run: |
          APK=$(find . -path '*build/outputs/apk/debug/*.apk' | head -n 1)
          test -n "$APK" || { echo "no APK was produced"; exit 1; }
          cp "$APK" app-debug.apk
          gh release create "build-${GITHUB_RUN_NUMBER}" app-debug.apk \
            --title "Build ${GITHUB_RUN_NUMBER}" \
            --notes "Debug APK from commit ${GITHUB_SHA::7}" --latest
```

4. Merge to main. The workflow starts on its own. Tell the user it takes about 5 to 15 minutes and say what you will check.
5. Check the run with the GitHub tools. When it succeeds, give the link:
   `https://github.com/OWNER/REPO/releases/latest/download/app-debug.apk`
   and the releases page `https://github.com/OWNER/REPO/releases` (every build is listed there).

## Pitfalls
- The APK is debug-signed: it installs directly, not through the Play Store. Say so.
- A private repo needs the user to be signed in to GitHub to download.
- If the build fails, read the failed step's log, fix the code, push again. Do not claim success before the run is green.
- Never put keys, tokens or passwords in the repo.

## Verification
The latest release has `app-debug.apk` attached, and the link above downloads it.
