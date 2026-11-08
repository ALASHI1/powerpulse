from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from . import services
from .auth import DeviceTokenAuthentication, IsDevice
from .models import Device, Event
from .serializers import (
    BootSerializer,
    ClaimSerializer,
    DeviceSerializer,
    EventSerializer,
    ReadingReplySerializer,
)


def _owned_device(request, device_id: str) -> Device:
    # Other users' devices return 404, not 403, so their existence isn't revealed.
    return get_object_or_404(Device, device_id=device_id, owner=request.user)


class ClaimView(APIView):
    def post(self, request):
        data = ClaimSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        device = services.claim_device(
            request.user,
            data.validated_data["device_id"],
            data.validated_data["claim_code"],
            data.validated_data["display_name"],
        )
        return Response({"device": DeviceSerializer(device).data}, status=status.HTTP_201_CREATED)


class DeviceListView(APIView):
    def get(self, request):
        devices = Device.objects.filter(owner=request.user).order_by("created_at")
        return Response({"devices": DeviceSerializer(devices, many=True).data})


class DeviceDetailView(APIView):
    def get(self, request, device_id: str):
        device = _owned_device(request, device_id)
        return Response({"device": DeviceSerializer(device).data})


class DeviceEventsView(APIView):
    def get(self, request, device_id: str):
        device = _owned_device(request, device_id)
        events = Event.objects.filter(device=device)[:100]
        return Response({"events": EventSerializer(events, many=True).data})


class ReadNowView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "read_now"

    def post(self, request, device_id: str):
        device = _owned_device(request, device_id)
        read_request = services.request_read_now(request.user, device)
        return Response(
            {"request_id": read_request.request_id, "status": "requested"},
            status=status.HTTP_202_ACCEPTED,
        )


class DeviceBootView(APIView):
    """Device -> server, once per boot. Authenticated by the device's own token."""

    authentication_classes = [DeviceTokenAuthentication]
    permission_classes = [IsDevice]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "device"

    def post(self, request):
        data = BootSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        result = services.record_boot(request.auth, **data.validated_data)
        return Response({"accepted": not result.duplicate}, status=status.HTTP_202_ACCEPTED)


class DeviceReadingView(APIView):
    """Device -> server, answers a "read now" request."""

    authentication_classes = [DeviceTokenAuthentication]
    permission_classes = [IsDevice]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "device"

    def post(self, request):
        data = ReadingReplySerializer(data=request.data)
        data.is_valid(raise_exception=True)
        accepted = services.record_on_demand_reading(request.auth, **data.validated_data)
        return Response({"accepted": accepted}, status=status.HTTP_202_ACCEPTED)
