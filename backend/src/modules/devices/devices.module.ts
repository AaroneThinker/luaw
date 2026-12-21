import { Module } from '@nestjs/common';
import { DevicesController } from './devices.controller.js';
import { DevicesService } from './devices.service.js';

/**
 * Devices: phones and smart POS terminals registered to Admins. The Super
 * Admin registers a device and gets a one-time setup code; the Admin links
 * it by logging in on the device with the code. Lost devices are
 * deactivated at once (sessions revoked, every request checks the device).
 * Field work takes the device from the login session.
 */
@Module({
  controllers: [DevicesController],
  providers: [DevicesService],
  exports: [DevicesService],
})
export class DevicesModule {}
