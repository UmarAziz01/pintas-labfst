"""CORS middleware dengan daftar origin dinamis.

`settings.CORS_ORIGINS` dibaca ulang setiap kali override konfigurasi
dimuat, sehingga perubahan dari UI berlaku tanpa restart backend.
"""

from fnmatch import fnmatchcase

from starlette.middleware.cors import CORSMiddleware

from app.core.app_config import allowed_cors_origins


class DynamicCORSMiddleware(CORSMiddleware):
    """CORSMiddleware yang daftar origin-nya diambil dari runtime config.

    Selain pencocokan persis, pola wildcard (mis. ``https://*.sinflab.my.id``)
    ikut didukung.
    """

    def is_allowed_origin(self, origin: str) -> bool:
        for pattern in allowed_cors_origins():
            if pattern == origin:
                return True
            if "*" in pattern and fnmatchcase(origin, pattern):
                return True
        return False
