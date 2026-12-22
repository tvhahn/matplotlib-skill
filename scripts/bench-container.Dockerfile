# Clean room for models that are not Claude (scripts/benchmark.py builds it).
# Their runs have no auto-mode safety check, so they never get the host.
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
        ca-certificates git ripgrep procps fontconfig fonts-dejavu fonts-liberation \
    && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir uv matplotlib seaborn pandas numpy scipy pillow
RUN useradd -m -u 1000 bench
USER bench
WORKDIR /workspace
