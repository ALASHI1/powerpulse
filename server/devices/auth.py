from django.contrib.auth.models import AnonymousUser
from rest_framework import authentication, exceptions, permissions

from .models import Device
from .services import authenticate_device_token


class DeviceTokenAuthentication(authentication.BaseAuthentication):
    """Authorization: Device <device_id>.<secret>

    On success the device is available as `request.auth`; `request.user` stays anonymous,
    so user-only views never accept a device by mistake.
    """

    keyword = "Device"

    def authenticate(self, request):
        header = authentication.get_authorization_header(request).decode("latin-1")
        if not header:
            return None
        scheme, _, token = header.partition(" ")
        if scheme != self.keyword:
            return None
        device = authenticate_device_token(token.strip())
        if device is None:
            raise exceptions.AuthenticationFailed("Invalid device credentials.")
        return (AnonymousUser(), device)

    def authenticate_header(self, request):
        return self.keyword


class IsDevice(permissions.BasePermission):
    def has_permission(self, request, view):
        return isinstance(request.auth, Device)
