# Picture maker: KRAN-K/Perchance-API (hidden Chromium driving perchance.org) behind the sync gateway.
# Only the sync container reaches it; no port is opened to the outside.
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends chromium xvfb xauth git ca-certificates fonts-liberation \
    && ln -sf /usr/bin/chromium /usr/local/bin/google-chrome && ln -sf /usr/bin/chromium /usr/local/bin/chrome \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
RUN git clone --depth 1 https://github.com/KRAN-K/Perchance-API.git . && pip install --no-cache-dir -r requirements.txt
RUN useradd -m -u 10002 maker && chown -R maker /app
USER maker
EXPOSE 8000
COPY --chown=maker start.sh /app/start.sh
RUN chmod +x /app/start.sh
# The app drives a window kept off-screen, so start.sh gives it a virtual screen. Port 8000 inside the container only.
CMD ["/app/start.sh"]
