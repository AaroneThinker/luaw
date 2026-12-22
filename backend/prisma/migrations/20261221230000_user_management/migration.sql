-- Users: temporary passwords that must be changed, when the password last
-- changed, and why an account was suspended or deactivated.

-- AlterTable
ALTER TABLE `users` ADD COLUMN `mustChangePassword` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `passwordChangedAt` DATETIME(3) NULL,
    ADD COLUMN `statusReason` VARCHAR(255) NULL;

