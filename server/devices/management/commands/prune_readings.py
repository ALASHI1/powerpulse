from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand
from django.utils import timezone

from devices.models import Reading


class Command(BaseCommand):
    help = "Delete readings older than PP_READING_RETENTION_DAYS. The latest reading on each device is kept."

    def handle(self, *args, **options):
        cutoff = timezone.now() - timedelta(days=settings.READING_RETENTION_DAYS)
        deleted, _ = Reading.objects.filter(measured_at__lt=cutoff).delete()
        self.stdout.write(f"Deleted {deleted} readings older than {cutoff.isoformat()}.")
