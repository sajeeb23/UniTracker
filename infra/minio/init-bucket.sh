#!/bin/sh
set -eu

echo "Configuring MinIO private bucket: ${S3_BUCKET}"
mc alias set local "${S3_ENDPOINT}" "${S3_ACCESS_KEY}" "${S3_SECRET_KEY}"

# Create bucket if it doesn't exist
mc mb --ignore-existing "local/${S3_BUCKET}"

# Explicitly forbid anonymous public access (strict private tenant isolation)
mc anonymous set none "local/${S3_BUCKET}"

echo "Bucket ${S3_BUCKET} is ready (private-only)."
