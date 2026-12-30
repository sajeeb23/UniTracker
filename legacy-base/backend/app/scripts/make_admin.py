"""Turn an existing account into an admin.

Usage (inside the backend folder or api container):
    python -m app.scripts.make_admin you@example.com
"""
from __future__ import annotations

import asyncio
import sys

from sqlalchemy import select

from app.core.db import get_session_factory
from app.models.enums import UserRole
from app.models.models import User


async def main(email: str) -> int:
    async with get_session_factory()() as db:
        user = (await db.execute(select(User).where(User.email == email.lower()))).scalar_one_or_none()
        if user is None:
            print(f"No account found for {email}. Register it on the website first.")
            return 1
        user.role = UserRole.admin
        await db.commit()
        print(f"{email} is now an admin.")
        return 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python -m app.scripts.make_admin <email>")
    sys.exit(asyncio.run(main(sys.argv[1])))
