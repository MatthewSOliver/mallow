FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && apt-get update && apt-get install -y --no-install-recommends ffmpeg libreoffice-core poppler-utils unzip && rm -rf /var/lib/apt/lists/*
COPY export-worker ./export-worker
CMD ["node", "export-worker/src/index.mjs"]
