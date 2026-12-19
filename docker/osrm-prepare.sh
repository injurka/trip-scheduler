#!/usr/bin/env bash
set -euo pipefail

# Use a new volume for each generation so a failed import leaves the live data intact.
export OSRM_REGION="${OSRM_REGION:-malaysia-singapore-brunei-$(date +%Y%m%d-%H%M%S)}"
compose=(docker compose -p trip-osrm -f "$(dirname "$0")/osrm.yml")
if [[ $# -eq 1 ]]; then
  file=$1
elif [[ $# -eq 0 ]]; then
  directory=$(mktemp -d)
  trap 'rm -f "$directory/map.pbf" "$directory/map.md5"; rmdir "$directory"' EXIT
  file="$directory/map.pbf"
  url=https://download.geofabrik.de/asia/malaysia-singapore-brunei-latest.osm.pbf
  curl -fsSL --retry 3 "$url.md5" -o "$directory/map.md5"
  curl -fsSL --retry 3 "$url" -o "$file"
  test "$(md5sum "$file" | cut -d' ' -f1)" = "$(cut -d' ' -f1 "$directory/map.md5")"
else
  echo 'Usage: bash docker/osrm-prepare.sh [region.osm.pbf]' >&2
  exit 1
fi

echo "OSRM_REGION=$OSRM_REGION"
"${compose[@]}" run --rm -T prepare < "$file"
"${compose[@]}" up -d
