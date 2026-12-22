-- Withdrawal requests made by staff for a saver without the app.

-- AlterTable
ALTER TABLE `withdrawal_requests` ADD COLUMN `requestedById` CHAR(36) NULL;

-- AddForeignKey
ALTER TABLE `withdrawal_requests` ADD CONSTRAINT `withdrawal_requests_requestedById_fkey` FOREIGN KEY (`requestedById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

