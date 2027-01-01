#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

[[ $# == 1 && $1 =~ ^[a-f0-9]{40}$ ]] || exit 2
revision=$1
image=pejvak-release:$revision
state=/etc/pejvak
config=/etc/nginx/sites-available/pejvak
volume=pejvak-production-data
purpose=pejvak-production
environment=$state/production.env

test -s "$environment"
test "$(stat -c '%a:%u' "$environment")" = 600:0
test "$(readlink -f /etc/nginx/sites-enabled/pejvak)" = "$config"
test "$(docker volume inspect --format '{{index .Labels "com.pejvak.purpose"}}' "$volume")" = "$purpose"
nginx -t

exec 9>/run/pejvak-production-release.lock
flock -n 9
scratch=$(mktemp -d /run/pejvak-release.XXXXXXXX)
backup=$scratch/previous.conf
candidate_id=
switched=false
verified=false

cleanup() {
    local status=$?
    if [[ $verified != true ]]; then
        if [[ $switched == true ]]; then
            if install -m 0644 "$backup" "$config" && nginx -t && systemctl reload nginx; then
                printf 'Restored the preceding HTTPS upstream.\n' >&2
            else
                printf 'Proxy rollback needs attention. Inspect %s.\n' "$backup" >&2
                return "$status"
            fi
        fi
        if [[ -n $candidate_id ]]; then docker rm -f "$candidate_id" >/dev/null || true; fi
    fi
    rm -rf -- "$scratch"
    return "$status"
}
trap cleanup EXIT

cp -- "$config" "$backup"
read -r hostname old_port < <(python3 - "$backup" <<'PY'
from pathlib import Path
import re, sys

text = Path(sys.argv[1]).read_text()
hosts = set(re.findall(r'^\s*server_name\s+([a-zA-Z0-9.-]+);\s*$', text, re.M))
ports = re.findall(r'^\s*proxy_pass http://127\.0\.0\.1:(5187|5188|5189);\s*$', text, re.M)
if len(hosts) != 1 or len(ports) != 1:
    raise SystemExit('Unexpected Pejvak site configuration.')
print(next(iter(hosts)), ports[0])
PY
)

case "$old_port" in
    5187) port=5188; old_container= ;;
    5188) port=5189; old_container=pejvak-production-5188 ;;
    5189) port=5188; old_container=pejvak-production-5189 ;;
    *) exit 1 ;;
esac
if [[ -n $old_container ]]; then
    test "$(docker inspect --format '{{index .Config.Labels "com.pejvak.purpose"}}' "$old_container")" = "$purpose"
fi
version=$(docker version --format '{{.Server.Version}}')
major=${version%%.*}
[[ $major =~ ^[0-9]+$ ]] && (( major >= 28 ))

docker image load --input /dev/stdin
test "$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")" = "$revision"
test "$(docker image inspect --format '{{.Config.User}}' "$image")" = 1654

candidate=pejvak-production-$port
if docker inspect --type=container "$candidate" >/dev/null 2>&1; then
    test "$(docker inspect --format '{{index .Config.Labels "com.pejvak.purpose"}}' "$candidate")" = "$purpose"
    docker rm -f "$candidate" >/dev/null
fi
test -z "$(ss -H -ltn "( sport = :$port )")"
gateway=$(docker network inspect bridge | python3 -c 'import ipaddress, json, sys; print(next(row["Gateway"] for row in json.load(sys.stdin)[0]["IPAM"]["Config"] if row.get("Gateway") and ipaddress.ip_address(row["Gateway"]).version == 4))')
candidate_id=$(docker run --detach --name "$candidate" --pull=never --restart unless-stopped \
    --label "com.pejvak.purpose=$purpose" --publish "127.0.0.1:$port:8080" \
    --cap-drop ALL --security-opt no-new-privileges=true --cpus=1 --memory=768m --pids-limit=256 \
    --log-opt max-size=10m --log-opt max-file=3 --env-file "$environment" \
    --env ASPNETCORE_ENVIRONMENT=Production --env DOTNET_ENVIRONMENT=Production \
    --env Pejvak__RequiredDatabase=pejvak_prod --env PcPreview=false \
    --env "TrustedProxy=$gateway" --env DataRoot=/data \
    --mount "type=volume,src=$volume,dst=/data" "$image")

ready=false
for ((i=0; i<40; i++)); do
    if curl --noproxy '*' --fail --silent --max-time 2 -o /dev/null "http://127.0.0.1:$port/health/ready"; then ready=true; break; fi
    [[ $(docker inspect --format '{{.State.Running}}' "$candidate_id") == true ]] || break
    sleep 1
done
if [[ $ready != true ]]; then
    printf 'New container did not pass PostgreSQL and app readiness. The current upstream was retained.\n' >&2
    exit 1
fi
curl --noproxy '*' --fail --silent --show-error --max-time 8 -H "Host: $hostname" -o /dev/null "http://127.0.0.1:$port/"

python3 - "$backup" "$scratch/candidate.conf" "$old_port" "$port" "$revision" <<'PY'
from pathlib import Path
import re, sys
source, destination, old_port, port, revision = sys.argv[1:]
text = Path(source).read_text()
text = re.sub(r'(?m)^[ \t]*add_header X-Pejvak-Release [^\n]+\n', '', text)
pattern = re.compile(rf'(?m)^([ \t]*)proxy_pass http://127\.0\.0\.1:{old_port};[ \t]*$')
text, count = pattern.subn(lambda match: f'{match[1]}proxy_pass http://127.0.0.1:{port};\n{match[1]}add_header X-Pejvak-Release "{revision}" always;', text)
if count != 1:
    raise SystemExit('Expected one live proxy target.')
Path(destination).write_text(text)
PY

switched=true
install -m 0644 "$scratch/candidate.conf" "$config"
nginx -t
systemctl reload nginx

for ((i=0; i<15; i++)); do
    if curl --noproxy '*' --fail --silent --show-error --max-time 5 \
        --resolve "$hostname:443:127.0.0.1" -D "$scratch/headers" -o /dev/null "https://$hostname/" &&
        grep -Fxi "X-Pejvak-Release: $revision" <(tr -d '\r' < "$scratch/headers"); then
        curl --noproxy '*' --fail --silent --show-error --max-time 5 \
            --resolve "$hostname:443:127.0.0.1" -o /dev/null "https://$hostname/admin/login"
        verified=true
        break
    fi
    sleep 1
done
test "$verified" = true
if [[ -n $old_container ]]; then docker stop --time 15 "$old_container" >/dev/null; fi
printf 'Verified HTTPS release %s on the PostgreSQL production profile.\n' "$revision"
