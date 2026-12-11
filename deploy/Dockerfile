# Two-stage image: build the React app, then run both Flask servers with gunicorn.
FROM node:22-slim AS web
WORKDIR /src/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
COPY ccb/ /src/ccb/
RUN npm run build            # writes /src/ccb/web/dist

FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir flask cryptography scikit-learn numpy joblib gunicorn
COPY ccb/ ccb/
COPY tools/ tools/
COPY deploy/gunicorn.conf.py deploy/
COPY --from=web /src/ccb/web/dist ccb/web/dist
ENV CCB_DATA_DIR=/data PYTHONUNBUFFERED=1
VOLUME /data
