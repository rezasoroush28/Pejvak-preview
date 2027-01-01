#!/usr/bin/env bash
set -euo pipefail

if [[ ${SSH_ORIGINAL_COMMAND:-} =~ ^deploy\ ([a-f0-9]{40})$ ]]; then
    exec sudo -n /usr/local/sbin/pejvak-release "${BASH_REMATCH[1]}"
fi
printf 'Expected deploy followed by a 40-character commit SHA.\n' >&2
exit 2
