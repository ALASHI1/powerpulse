import re

from django.core.management.base import BaseCommand, CommandError
from django.db import IntegrityError

from devices import services
from devices.serializers import CLAIM_CODE_ALPHABET


class Command(BaseCommand):
    help = (
        "Register a new device at the factory. Prints the device token ONCE; "
        "flash it onto the device. It is not stored in plain text."
    )

    def add_arguments(self, parser):
        parser.add_argument("device_id", help="e.g. PP-000001")
        parser.add_argument("claim_code", help="8 characters from the claim-code alphabet, printed on the label")

    def handle(self, *args, **options):
        device_id = options["device_id"]
        claim_code = options["claim_code"]
        if not re.fullmatch(r"PP-\d{6}", device_id):
            raise CommandError("device_id must look like PP-000001.")
        if not re.fullmatch(rf"[{CLAIM_CODE_ALPHABET}]{{8}}", claim_code):
            raise CommandError("claim_code must be 8 characters from the allowed alphabet.")

        try:
            token = services.provision_device(device_id, claim_code)
        except IntegrityError as exc:
            raise CommandError(f"{device_id} is already provisioned.") from exc

        self.stdout.write(self.style.SUCCESS(f"Provisioned {device_id}."))
        self.stdout.write("Device token (shown once, flash it to the device now):")
        self.stdout.write(token)
