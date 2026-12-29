# Isolated Android build worker for MeowPack Web-to-APK Studio.
# Builds run in a disposable container per job with no inbound ports.
FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates curl unzip openjdk-17-jdk-headless \
  && rm -rf /var/lib/apt/lists/*

ENV JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
ENV ANDROID_HOME=/opt/android-sdk
ENV ANDROID_SDK_ROOT=/opt/android-sdk

# Android command-line tools, platform 35 and build-tools 35.
RUN mkdir -p /opt/android-sdk/cmdline-tools \
  && curl -fsSL https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip -o /tmp/cmdline.zip \
  && unzip -q /tmp/cmdline.zip -d /tmp/cmdline \
  && mv /tmp/cmdline/cmdline-tools /opt/android-sdk/cmdline-tools/latest \
  && yes | /opt/android-sdk/cmdline-tools/latest/bin/sdkmanager --licenses >/dev/null \
  && /opt/android-sdk/cmdline-tools/latest/bin/sdkmanager "platforms;android-35" "build-tools;35.0.0" "platform-tools" >/dev/null \
  && rm -rf /tmp/cmdline /tmp/cmdline.zip

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY template ./template
COPY src ./src

ENV WORKER_KEY_DIR=/var/lib/meowpack-worker/keys
ENV BUILD_WORKSPACE_ROOT=/var/lib/meowpack-worker/builds
RUN mkdir -p /var/lib/meowpack-worker/keys /var/lib/meowpack-worker/builds \
  && chmod 700 /var/lib/meowpack-worker \
  && useradd --create-home --uid 10001 worker \
  && chown -R worker:worker /app /var/lib/meowpack-worker

USER worker
EXPOSE 10000
CMD ["node", "src/worker.mjs"]
