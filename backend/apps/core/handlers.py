"""How the API answers errors. Apart from errors.py, which models import: this needs REST
framework's views, and those load the realm models through the default permission classes."""

from rest_framework.exceptions import ValidationError
from rest_framework.views import exception_handler as default_handler

from .errors import UserFacingError


def exception_handler(exc, context):
    """REST framework's own, with a UserFacingError as a 400 that carries its message."""
    if isinstance(exc, UserFacingError):
        exc = ValidationError({exc.field: [exc.message]} if exc.field else {"detail": exc.message})
    return default_handler(exc, context)
