# 2%Ai Pi server

Setup notes for the 16 GB Raspberry Pi 5 that runs the AI behind the 2%Ai web chat
(2pct.app/app), a possible Android app, and family photo storage.
Nothing secret lives here: no keys, no passwords.

## Layout

| Path | What | Drive |
| --- | --- | --- |
| `/srv/data` | 5 TB WD My Passport (spinning hard drive), ext4, label `models` | USB |
| `/srv/data/models` | Ollama models and its identity key | USB |
| `/srv/data/photos` | Family photo storage | USB |

Planned: a 1 TB NVMe SSD on an M.2 HAT. Models move there for fast loading; photos stay on the 5 TB drive.

## Setup (what was done)

1. Format the drive and mount it at `/srv/data` (GPT, ext4, `nofail` in `/etc/fstab` so the Pi boots without it).
2. Install Docker: `curl -fsSL https://get.docker.com | sudo sh`
3. Start the server: `sudo docker compose up -d` in this folder.
4. Download the model: `sudo docker exec ollama ollama pull huihui_ai/qwen3-abliterated:4b`

## Use

- API: `http://<pi-address>:11434` (home network only; Ollama has no login, so never forward this port).
- Turn thinking off for fast answers (about 2.6 s warm instead of minutes):
  send `"think": false` to `/api/generate`, or `/no_think` in the prompt is not enough for this model.
- First load from the hard drive is slow (about a minute); keep-alive holds the model for 24 h.

## Notes

- Do not copy or share `/srv/data/models/id_ed25519` (Ollama's identity key).
- Reserve the Pi's address in the home router so the web chat always finds it.
