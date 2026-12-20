-- Savings are collected in cash only: remove remote deposits (deposit_requests,
-- the DEPOSIT entry type, mobile-money payment methods), replace
-- receiving_accounts with bank_accounts where Admins bank collected cash, and add
-- the fields field work needs: idempotent offline registrations and cash
-- handovers, OTP codes, and reasons/reviewers on reversals.
--
-- Deposits were never built, so deposit_requests and receiving_accounts hold no
-- real data. The enum changes fail if any row still uses DEPOSIT, MTN_MOMO or
-- AIRTEL_MONEY.

-- DropForeignKey
ALTER TABLE `receiving_accounts` DROP FOREIGN KEY `receiving_accounts_currencyCode_fkey`;

-- DropForeignKey
ALTER TABLE `deposit_requests` DROP FOREIGN KEY `deposit_requests_saverId_fkey`;

-- DropForeignKey
ALTER TABLE `deposit_requests` DROP FOREIGN KEY `deposit_requests_accountId_fkey`;

-- DropForeignKey
ALTER TABLE `deposit_requests` DROP FOREIGN KEY `deposit_requests_receivingAccountId_fkey`;

-- DropForeignKey
ALTER TABLE `deposit_requests` DROP FOREIGN KEY `deposit_requests_ledgerEntryId_fkey`;

-- AlterTable
ALTER TABLE `saver_profiles` ADD COLUMN `deviceId` CHAR(36) NULL,
    ADD COLUMN `idempotencyKey` CHAR(36) NULL,
    ADD COLUMN `registeredAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `ledger_entries` RENAME COLUMN `approvedById` TO `reviewedById`,
    RENAME COLUMN `approvedAt` TO `reviewedAt`,
    ADD COLUMN `reason` VARCHAR(255) NULL,
    MODIFY `type` ENUM('COLLECTION', 'WITHDRAWAL', 'REVERSAL') NOT NULL;

-- AlterTable
ALTER TABLE `collections` DROP COLUMN `method`,
    DROP COLUMN `reference`;

-- AlterTable
ALTER TABLE `cash_handovers` ADD COLUMN `bankAccountId` CHAR(36) NULL,
    ADD COLUMN `deviceId` CHAR(36) NULL,
    ADD COLUMN `idempotencyKey` CHAR(36) NOT NULL,
    ADD COLUMN `latitude` DECIMAL(9, 6) NULL,
    ADD COLUMN `longitude` DECIMAL(9, 6) NULL,
    MODIFY `method` ENUM('CASH', 'BANK') NOT NULL;

-- AlterTable
ALTER TABLE `withdrawal_requests` MODIFY `payoutMethod` ENUM('CASH', 'BANK') NOT NULL;

-- DropTable
DROP TABLE `receiving_accounts`;

-- DropTable
DROP TABLE `deposit_requests`;

-- CreateTable
CREATE TABLE `otp_codes` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NULL,
    `purpose` ENUM('PHONE_VERIFICATION', 'PASSWORD_RESET') NOT NULL,
    `channel` ENUM('SMS', 'EMAIL') NOT NULL,
    `destination` VARCHAR(191) NOT NULL,
    `codeHash` CHAR(64) NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `expiresAt` DATETIME(3) NOT NULL,
    `consumedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `otp_codes_destination_purpose_createdAt_idx`(`destination`, `purpose`, `createdAt`),
    INDEX `otp_codes_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bank_accounts` (
    `id` CHAR(36) NOT NULL,
    `currencyCode` CHAR(3) NOT NULL,
    `bankName` VARCHAR(100) NOT NULL,
    `branch` VARCHAR(100) NULL,
    `accountName` VARCHAR(150) NOT NULL,
    `accountNumber` VARCHAR(50) NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `bank_accounts_bankName_accountNumber_key`(`bankName`, `accountNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `saver_profiles_idempotencyKey_key` ON `saver_profiles`(`idempotencyKey`);

-- CreateIndex
CREATE UNIQUE INDEX `cash_handovers_idempotencyKey_key` ON `cash_handovers`(`idempotencyKey`);

-- AddForeignKey
ALTER TABLE `saver_profiles` ADD CONSTRAINT `saver_profiles_deviceId_fkey` FOREIGN KEY (`deviceId`) REFERENCES `devices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `otp_codes` ADD CONSTRAINT `otp_codes_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bank_accounts` ADD CONSTRAINT `bank_accounts_currencyCode_fkey` FOREIGN KEY (`currencyCode`) REFERENCES `currencies`(`code`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cash_handovers` ADD CONSTRAINT `cash_handovers_bankAccountId_fkey` FOREIGN KEY (`bankAccountId`) REFERENCES `bank_accounts`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cash_handovers` ADD CONSTRAINT `cash_handovers_deviceId_fkey` FOREIGN KEY (`deviceId`) REFERENCES `devices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

