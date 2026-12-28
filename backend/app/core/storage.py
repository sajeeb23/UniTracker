from __future__ import annotations

import hashlib
from typing import Tuple
from uuid import UUID

import boto3
from botocore.client import Config
from botocore.exceptions import ClientError

from app.core.config import get_settings


def build_private_pdf_key(user_id: UUID, snapshot_id: UUID) -> str:
    """Canonical private storage key enforcing strict per-user prefix isolation."""
    return f"users/{user_id}/imports/{snapshot_id}.pdf"


def validate_user_key_ownership(key: str, user_id: UUID) -> None:
    expected_prefix = f"users/{user_id}/imports/"
    if not key.startswith(expected_prefix) or ".." in key:
        raise PermissionError("Storage key violates strict tenant isolation")


class PrivateStorageClient:
    def __init__(self) -> None:
        settings = get_settings()
        self.bucket = settings.s3_bucket
        self._client = boto3.client(
            "s3",
            endpoint_url=settings.s3_endpoint,
            aws_access_key_id=settings.s3_access_key,
            aws_secret_access_key=settings.s3_secret_key,
            region_name=settings.s3_region,
            config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
        )

    def put_user_pdf(self, user_id: UUID, snapshot_id: UUID, content: bytes) -> Tuple[str, str]:
        key = build_private_pdf_key(user_id, snapshot_id)
        sha256_hex = hashlib.sha256(content).hexdigest()
        kwargs = {
            "Bucket": self.bucket,
            "Key": key,
            "Body": content,
            "ContentType": "application/pdf",
            "Metadata": {
                "user-id": str(user_id),
                "snapshot-id": str(snapshot_id),
                "sha256": sha256_hex,
            },
        }
        if "amazonaws.com" in (self._client.meta.endpoint_url or ""):
            kwargs["ServerSideEncryption"] = "AES256"
        self._client.put_object(**kwargs)
        return key, sha256_hex

    def get_user_pdf(self, user_id: UUID, key: str) -> bytes:
        validate_user_key_ownership(key, user_id)
        obj = self._client.get_object(Bucket=self.bucket, Key=key)
        return obj["Body"].read()

    def generate_presigned_get(self, user_id: UUID, key: str, expires_seconds: int = 300) -> str:
        validate_user_key_ownership(key, user_id)
        return self._client.generate_presigned_url(
            ClientMethod="get_object",
            Params={"Bucket": self.bucket, "Key": key},
            ExpiresIn=expires_seconds,
        )

    def delete_user_pdf(self, user_id: UUID, key: str) -> None:
        validate_user_key_ownership(key, user_id)
        try:
            self._client.delete_object(Bucket=self.bucket, Key=key)
        except ClientError:
            pass


_storage: PrivateStorageClient | None = None


def get_storage() -> PrivateStorageClient:
    global _storage
    if _storage is None:
        _storage = PrivateStorageClient()
    return _storage
