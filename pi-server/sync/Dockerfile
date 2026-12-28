FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY auth.py store.py gateway.py github.py repos.py web.py routes.py relay.py keepalive.py legal.py sessions.py images.py app.py ./
RUN useradd -r -u 10001 homeai && mkdir /data && chown homeai /data
USER homeai
EXPOSE 8650
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8650"]
