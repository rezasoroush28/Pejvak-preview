#!/usr/bin/env bash
set -Eeuo pipefail

provider=${1:?SQLite or PostgreSQL required}
scratch=$(mktemp -d "${RUNNER_TEMP:-/tmp}/pejvak-ci.XXXXXXXX")
pg_container=
app_pid=

cleanup() {
    local result=$?
    if (( result != 0 )) && [[ -f $scratch/app.log ]]; then cat "$scratch/app.log" >&2; fi
    if [[ -n $app_pid ]]; then kill "$app_pid" 2>/dev/null || true; wait "$app_pid" 2>/dev/null || true; fi
    if [[ -n $pg_container ]]; then docker rm -fv "$pg_container" >/dev/null || true; fi
    rm -rf -- "$scratch"
    return "$result"
}
trap cleanup EXIT

export ADMIN_PASSWORD=PejvakCiAdministratorOnly EDITOR_PASSWORD=PejvakCiEditorOnly
export Admin__Password=$ADMIN_PASSWORD Editor__Password=$EDITOR_PASSWORD
export ASPNETCORE_ENVIRONMENT=Development DataRoot="$scratch/data" QA_PORT=5186
export ConnectionStrings__Site=
case "$provider" in
    SQLite) ;;
    PostgreSQL)
        pg_container=$(docker run --detach --rm --publish 127.0.0.1::5432 \
            --env POSTGRES_PASSWORD=PejvakDisposableCiOnly --env POSTGRES_DB=pejvak_dev postgres:17-alpine)
        pg_port=$(docker port "$pg_container" 5432/tcp)
        pg_port=${pg_port##*:}
        postgres_ready=false
        for ((i=0; i<40; i++)); do
            if docker exec "$pg_container" pg_isready -h 127.0.0.1 -U postgres -d pejvak_dev >/dev/null 2>&1; then
                postgres_ready=true
                break
            fi
            sleep 1
        done
        if [[ $postgres_ready != true ]]; then docker logs "$pg_container" >&2; exit 1; fi
        export ConnectionStrings__Site="Host=127.0.0.1;Port=$pg_port;Database=pejvak_dev;Username=postgres;Password=PejvakDisposableCiOnly"
        ;;
    *) printf 'Unsupported CI provider: %s\n' "$provider" >&2; exit 2 ;;
esac

dotnet src/Pejvak.Web/bin/Release/net10.0/Pejvak.Web.dll --urls "http://127.0.0.1:$QA_PORT" >"$scratch/app.log" 2>&1 &
app_pid=$!
app_ready=false
for ((i=0; i<45; i++)); do
    if curl --fail --silent --max-time 2 -o /dev/null "http://127.0.0.1:$QA_PORT/health/ready"; then app_ready=true; break; fi
    kill -0 "$app_pid" 2>/dev/null || break
    sleep 1
done
test "$app_ready" = true
node tests/cms.cjs
