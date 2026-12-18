FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg espeak-ng libsndfile1 curl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY voice.py ./
RUN useradd -r -u 10001 voiceapp && mkdir -p /models && chown voiceapp /models
USER voiceapp
ENV HOME=/models HF_HOME=/models/hf HF_HUB_DISABLE_XET=1
EXPOSE 8000
CMD ["uvicorn", "voice:app", "--host", "0.0.0.0", "--port", "8000"]
