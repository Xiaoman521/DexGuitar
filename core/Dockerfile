FROM node:22-bookworm-slim AS audio_runtime
FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 PORT=8080
WORKDIR /app
COPY --from=audio_runtime /usr/local/bin/node /usr/local/bin/node
RUN apt-get update && apt-get install -y --no-install-recommends libstdc++6 libgomp1 libgl1 libglfw3 libegl1 \
    && rm -rf /var/lib/apt/lists/* && node --version
COPY requirements.txt .
RUN pip install --no-cache-dir --only-binary=:all: -r requirements.txt && python -c "import mujoco, scipy, numpy"
COPY service.py planner.py lesson.py inspection.py practice.json ./
COPY engine ./engine
USER 65532:65532
RUN python -c 'from service import render; assert render({"notes":[{"time":0.1,"duration":0.4,"midi":67}]})["audio_wav"].startswith("UklG")'
CMD ["sh","-c","exec gunicorn --workers 1 --threads 1 --timeout 260 --bind 0.0.0.0:$PORT service:app"]
