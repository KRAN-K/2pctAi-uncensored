# 2%Ai sync server

Keeps chats, projects and a few settings the same on the desktop app, the
website chat and the Android app, per Google account. Runs on the 16 GB Pi.

- Sign-in: each app sends a Google ID token; the server checks it, checks the
  client ID, and checks the email is in `allowed_emails.txt` (edit the file to
  add family, no restart).
- Data: SQLite at `/srv/data/sync/sync.db`, separate per Google account.
- Merge: per item the newest edit wins; deletes leave a marker so other
  devices delete too.
- Secrets never sync: the apps send only a fixed list of settings, and the
  server refuses any item with a key name like token/secret/password/apiKey.

## Run

    cd pi-server/sync
    cp .env.example .env                        # put the Google client IDs in
    cp allowed_emails.example.txt allowed_emails.txt   # your and family emails
    sudo mkdir -p /srv/data/sync && sudo chown 10001 /srv/data/sync
    sudo docker compose up -d --build
    curl http://localhost:8650/healthz

## Reaching it from outside

Publish only `/v1/*` (for example as `https://2pct.app/sync/`) from the 8 GB
Pi's web server, pointing at `http://<16GB-pi>:8650`. Never publish Ollama
(port 11434): it has no login.

## Tests

    pip install fastapi uvicorn google-auth requests pytest httpx
    python3 -m pytest -q tests

## Home AI gateway and free search (same sign-in)

- `GET /v1/ai/models`, `POST /v1/ai/chat/completions` (OpenAI shape, streams):
  the Pi's Ollama, only for approved Google accounts. Ollama stays private.
- `GET /v1/search?q=...&n=5`: DuckDuckGo results, no key, no account.
- Set `OLLAMA_URL` (default `http://host.docker.internal:11434`) in `.env`.
- Every request carries `Authorization: Bearer <Google ID token>`.

## Access codes (Home AI without Google sign-in)

An app can use the Home AI with an access code instead of a Google sign-in.
Each person gets their own code, so one can be cancelled alone.

- The server keeps only a hash: a line `name:sha256-of-the-code` in
  `access_codes.txt` (re-read when the file changes, no restart).
- Make a code and its line (the code shows on your screen once; type it into
  the app, never into chat):

      code=$(openssl rand -hex 24); echo "$code"
      echo "doug:$(printf %s "$code" | sha256sum | cut -d' ' -f1)" >> access_codes.txt

- To cancel a code, delete its line.
- A code opens only the Home AI routes (`/v1/models`, `/v1/chat/completions`,
  `/v1/ai/*`, `/v1/search`). It does not open sync.
- The OpenAI paths `/v1/models` and `/v1/chat/completions` let any
  OpenAI-compatible app use the Pi: address `https://<your-host>/ai/v1`, key = the code.
