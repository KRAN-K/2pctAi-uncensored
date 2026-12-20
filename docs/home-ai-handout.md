# 2%Ai Home AI handout

What we built and how to use it. Saturday, December 19, 2026.

## The setup

- **16 GB Pi** (prompt `white16gb@pi16`): runs the AI (Ollama), the sync gateway at ai.2pct.app, voice, and the repo index. Models live on the 2 TB NVMe at /srv/nvme.
- **8 GB Pi** (prompt `white@white`): serves the website at https://2pct.app/Ai/ through the Cloudflare tunnel.
- **Phone app (APK)** and **website** both talk to the 16 GB Pi.

## What's new

- **Pi models first on the phone.** The APK switches to a Pi model on its own when it connects.
- **GitHub fold.** Phone: tap a repo for Copy link or Open in browser. Website: a GitHub dropdown above Projects, a checkbox on each repo, a Selected refresh button and an All refresh button.
- **Web access (stage 1).** The website chat can search the web and read pages through the Pi. Reads only.
- **Model routes.** Models page, top section: an ordered list of models. Auto goes down the list. Use this one stays on a single model.

## Model routes

- Auto starts at the top and skips hosted routes until you mark **Free plan confirmed** on the Models page. Confirm the provider's current plan and billing settings first. A hosted model hands off at 90% of its daily request budget, or when the host says it is out.
- Change the order with the arrows. Turn a row off with its box.
- Hosted rows (Uncensored Labs, Venice via OpenRouter) need your own key, pasted on the Models page only. It is stored on the Pi and never shown again.
- Pi rows must be installed first (Install on the Pi).
- Add more hosted models with "+ Add another hosted model".
- The free Venice model is gone. Uncensored Labs gives a one-time $0.10 credit. The Pi models are the free, unlimited base.

## Update steps

- **16 GB Pi after server changes:** `cd ~/2pct && git pull -q`, then `cd pi-server/sync && docker compose up -d --build`, then `curl localhost:8650/healthz` should say 200.
- **8 GB Pi after website changes:** download aibeta.tar.gz from the aibeta-latest release, unpack to Ai.new, rsync into AiBeta, check `localhost:8095/Ai/` says 200, then Ctrl+Shift+R in the browser.
- **Phone app:** a new APK means a rebuild, which replaces the android-latest download. Ask first.

## Rules

- Never paste keys, tokens or passwords in chat. Type them only on your own screens.
- Anything that acts on your behalf asks first.

## Still open

- Chat error HTTP 400: the cause so far was picking a hosted route with no key. Pick Auto or a Pi model.
- APK rebuild for the phone repo Copy link / Open in browser buttons.
- Web access stages 2 (Pi browser) and 3 (Windows and Android control) are not started.
- The old model copy on the 5 TB USB drive can be deleted when you say so.
