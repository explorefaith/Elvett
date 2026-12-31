# Isolated MeowPack security scanner worker (static analysis + OpenRouter + finalize).
# The scanner uses only the Python standard library.
#
# For dynamic emulator analysis, run this image (or the same code) on a
# dedicated Linux host with Android SDK, emulator/AVD, adb and optionally
# apksigner installed, and enable DYNAMIC_ANALYSIS_ENABLED=1. Never run the
# dynamic worker on the website backend.
FROM python:3.12-slim

RUN useradd --create-home --shell /usr/sbin/nologin scanner \
    && mkdir -p /app \
    && chown -R scanner:scanner /app

WORKDIR /app
COPY --chown=scanner:scanner meowscan ./meowscan

USER scanner
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

ENTRYPOINT ["python3", "-m", "meowscan.worker"]
