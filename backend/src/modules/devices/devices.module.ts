import { Module } from '@nestjs/common';
import { DevicesService } from './devices.service.js';

/**
 * Devices: phones and smart POS terminals registered to Admins.
 * Built: the check that field work comes from the Admin's own active device.
 * Next: register and list devices, remote deactivation of lost devices,
 * refusing logins from deactivated devices.
 */
@Module({
  providers: [DevicesService],
  exports: [DevicesService],
})
export class DevicesModule {}
