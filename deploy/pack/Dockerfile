# Koro Maps region pack builder.
#
# Routing tiles come from the official Valhalla 3.9.3 image, the same engine
# version as the server stack. tippecanoe 2.79.0 is built from source at a
# pinned tag in the first stage; osmium-tool converts the OSM extract.
#
# Build and run it through scripts/build-region-pack.sh, not by hand.

FROM ubuntu:24.04 AS tippecanoe-builder

ARG TIPPECANOE_VERSION=2.79.0

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates git make g++ libsqlite3-dev zlib1g-dev \
 && rm -rf /var/lib/apt/lists/*

RUN git clone --depth 1 --branch "${TIPPECANOE_VERSION}" \
      https://github.com/felt/tippecanoe.git /src/tippecanoe \
 && make -C /src/tippecanoe -j"$(nproc)"


FROM ghcr.io/valhalla/valhalla:3.9.3

# osmium-tool for the OSM extract; python3 is already in the Valhalla image.
RUN apt-get update \
 && apt-get install -y --no-install-recommends osmium-tool \
 && rm -rf /var/lib/apt/lists/*

COPY --from=tippecanoe-builder /src/tippecanoe/tippecanoe /usr/local/bin/tippecanoe
COPY --from=tippecanoe-builder /src/tippecanoe/tile-join /usr/local/bin/tile-join

COPY build_pack.py /opt/michi/build_pack.py

ENTRYPOINT ["python3", "/opt/michi/build_pack.py"]
