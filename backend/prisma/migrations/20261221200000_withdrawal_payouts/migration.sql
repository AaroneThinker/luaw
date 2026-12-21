-- Withdrawals: saver note, cancellation, payout details (device, GPS,
-- whether cash came out of an Admin's cash in hand, balance on the
-- receipt), and the account's currency for cash-in-hand totals.

-- AlterTable: currencyCode is added nullable, filled from the account,
-- then made required, so existing rows are kept.
ALTER TABLE `withdrawal_requests` ADD COLUMN `balanceAfter` DECIMAL(18, 2) NULL,
    ADD COLUMN `cancelledAt` DATETIME(3) NULL,
    ADD COLUMN `currencyCode` CHAR(3) NULL,
    ADD COLUMN `deviceId` CHAR(36) NULL,
    ADD COLUMN `fromCashInHand` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `latitude` DECIMAL(9, 6) NULL,
    ADD COLUMN `longitude` DECIMAL(9, 6) NULL,
    ADD COLUMN `saverNote` VARCHAR(255) NULL,
    MODIFY `payoutMethod` ENUM('CASH', 'BANK') NULL,
    MODIFY `status` ENUM('PENDING', 'APPROVED', 'PAID', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'PENDING';

UPDATE `withdrawal_requests` w
    JOIN `accounts` a ON a.`id` = w.`accountId`
    SET w.`currencyCode` = a.`currencyCode`;

ALTER TABLE `withdrawal_requests` MODIFY `currencyCode` CHAR(3) NOT NULL;

-- CreateIndex
CREATE INDEX `withdrawal_requests_saverId_createdAt_idx` ON `withdrawal_requests`(`saverId`, `createdAt`);

-- CreateIndex
CREATE INDEX `withdrawal_requests_accountId_status_idx` ON `withdrawal_requests`(`accountId`, `status`);

-- CreateIndex
CREATE INDEX `withdrawal_requests_paidOutById_currencyCode_paidOutAt_idx` ON `withdrawal_requests`(`paidOutById`, `currencyCode`, `paidOutAt`);

-- AddForeignKey
ALTER TABLE `withdrawal_requests` ADD CONSTRAINT `withdrawal_requests_currencyCode_fkey` FOREIGN KEY (`currencyCode`) REFERENCES `currencies`(`code`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `withdrawal_requests` ADD CONSTRAINT `withdrawal_requests_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `withdrawal_requests` ADD CONSTRAINT `withdrawal_requests_paidOutById_fkey` FOREIGN KEY (`paidOutById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
