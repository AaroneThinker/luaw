-- Device enrollment: a one-time setup code links a phone or POS terminal to
-- its Admin, then a device secret proves later logins come from it. Also a
-- label, and who deactivated a device and why.

-- AlterTable
ALTER TABLE `devices` ADD COLUMN `deactivatedById` CHAR(36) NULL,
    ADD COLUMN `deactivationReason` VARCHAR(255) NULL,
    ADD COLUMN `enrolledAt` DATETIME(3) NULL,
    ADD COLUMN `enrollmentCodeHash` CHAR(64) NULL,
    ADD COLUMN `enrollmentExpiresAt` DATETIME(3) NULL,
    ADD COLUMN `label` VARCHAR(100) NULL,
    ADD COLUMN `secretHash` CHAR(64) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `devices_enrollmentCodeHash_key` ON `devices`(`enrollmentCodeHash`);

