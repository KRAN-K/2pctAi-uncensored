#!/bin/sh
# Virtual screen for the off-screen browser window, then the picture-maker API on port 8000.
rm -f /tmp/.X99-lock
Xvfb :99 -screen 0 1280x800x24 -nolisten tcp >/tmp/xvfb.log 2>&1 &
export DISPLAY=:99
sleep 2
exec python -u -m uvicorn app:app --host 0.0.0.0 --port 8000
