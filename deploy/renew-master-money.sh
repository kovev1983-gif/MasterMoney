#!/bin/sh
set -eu

if [ "${RENEWED_LINEAGE:-}" = /etc/letsencrypt/live/master-money-save.com ]; then
    nginx -t
    systemctl reload nginx
fi
