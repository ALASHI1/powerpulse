"""One error shape for every response: {"error": {"code", "message", "details"}}."""

from rest_framework import exceptions, status
from rest_framework.response import Response
from rest_framework.views import exception_handler

from .services import ServiceError

DRF_CODES = {
    status.HTTP_400_BAD_REQUEST: "VALIDATION_FAILED",
    status.HTTP_401_UNAUTHORIZED: "UNAUTHENTICATED",
    status.HTTP_403_FORBIDDEN: "FORBIDDEN",
    status.HTTP_404_NOT_FOUND: "NOT_FOUND",
    status.HTTP_405_METHOD_NOT_ALLOWED: "METHOD_NOT_ALLOWED",
    status.HTTP_429_TOO_MANY_REQUESTS: "RATE_LIMITED",
}


def _body(code: str, message: str, details=None) -> dict:
    return {"error": {"code": code, "message": message, "details": details}}


def api_exception_handler(exc, context):
    if isinstance(exc, ServiceError):
        return Response(_body(exc.code, exc.message), status=exc.status)

    response = exception_handler(exc, context)
    if response is None:
        # Unexpected errors: log on the server (Django does), return nothing internal.
        return Response(_body("INTERNAL", "Unexpected server error."), status=500)

    code = DRF_CODES.get(response.status_code, "ERROR")
    if isinstance(exc, exceptions.ValidationError):
        message, details = "Request body failed validation.", response.data
    else:
        message, details = str(getattr(exc, "detail", "Not found.")), None
    response.data = _body(code, message, details)
    return response
