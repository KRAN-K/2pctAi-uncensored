#!/bin/bash
# Installs the 2%Ai Device Helper for YOUR user on this computer (Linux with systemd).
# It listens on 127.0.0.1 only, needs a secret token, and is never started as root.
set -e
if [ "$(id -u)" = 0 ]; then echo "Run this as your normal user, not root."; exit 1; fi
BASE="${HELPER_BASE:-https://2pct.app/Ai/device-helper}"
D="$HOME/.local/share/2pct-device"; C="$HOME/.config/2pct-device"
mkdir -p "$D" "$C" "$HOME/.config/systemd/user"
curl -fsSL "$BASE/helper.py" -o "$D/helper.py"
if [ ! -s "$C/token" ]; then (umask 077; head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$C/token"); fi
chmod 600 "$C/token"
cat > "$HOME/.config/systemd/user/2pct-device.service" <<EOF
[Unit]
Description=2%Ai Device Helper
[Service]
ExecStart=/usr/bin/python3 $D/helper.py
Restart=on-failure
[Install]
WantedBy=default.target
EOF
systemctl --user daemon-reload
systemctl --user enable --now 2pct-device.service
loginctl enable-linger "$USER" 2>/dev/null || true
sleep 2
if curl -fsS -H "Authorization: Bearer $(cat "$C/token")" http://127.0.0.1:8799/v1/info; then echo; else echo "The helper did not answer."; exit 1; fi
if command -v wl-copy >/dev/null 2>&1 && [ -n "$WAYLAND_DISPLAY" ]; then wl-copy < "$C/token" && echo "The token is on your clipboard. Paste it into the 2%Ai chat settings."
elif command -v xclip >/dev/null 2>&1 && [ -n "$DISPLAY" ]; then xclip -selection clipboard < "$C/token" && echo "The token is on your clipboard. Paste it into the 2%Ai chat settings."
else echo "Copy the token from this file: $C/token"; fi
