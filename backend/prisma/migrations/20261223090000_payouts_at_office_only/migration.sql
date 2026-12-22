-- Withdrawals are paid out at the office from the web app, never from a
-- phone or POS terminal, so payouts no longer keep a device or GPS position.

-- AlterTable
ALTER TABLE `withdrawal_requests` DROP COLUMN `deviceId`,
    DROP COLUMN `latitude`,
    DROP COLUMN `longitude`;

