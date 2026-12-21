"""Buat pasangan kunci VAPID untuk notifikasi Web Push.

Jalankan sekali, lalu salin output ke ``.env`` backend::

    VAPID_PUBLIC_KEY=...
    VAPID_PRIVATE_KEY=...
    VAPID_SUBJECT=mailto:notifications@sinflab.my.id

Kunci privat jangan pernah dibagikan atau masuk ke repositori.
"""

import sys

from app.modules.notifications.push import generate_vapid_keys


def main() -> int:
    private_key, public_key = generate_vapid_keys()
    print("Tambahkan baris berikut ke .env backend:")
    print()
    print(f"VAPID_PUBLIC_KEY={public_key}")
    print(f"VAPID_PRIVATE_KEY={private_key}")
    print("VAPID_SUBJECT=mailto:notifications@sinflab.my.id")
    return 0


if __name__ == "__main__":
    sys.exit(main())
