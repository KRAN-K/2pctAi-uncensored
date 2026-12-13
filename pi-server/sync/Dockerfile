FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY auth.py store.py gateway.py app.py ./
RUN useradd -r -u 10001 sync && mkdir /data && chown sync /data
USER sync
EXPOSE 8650
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8650"]
