-- Reversal requests: a rejected request can be asked again, so an entry
-- can have several reversal rows (only one PENDING or APPROVED). reviewNote
-- keeps why a request was rejected, apart from why it was asked for.

-- DropForeignKey
ALTER TABLE `ledger_entries` DROP FOREIGN KEY `ledger_entries_reversesId_fkey`;

-- DropIndex
DROP INDEX `ledger_entries_reversesId_key` ON `ledger_entries`;

-- AlterTable
ALTER TABLE `ledger_entries` ADD COLUMN `reviewNote` VARCHAR(255) NULL;

-- CreateIndex
CREATE INDEX `ledger_entries_reversesId_idx` ON `ledger_entries`(`reversesId`);

-- CreateIndex
CREATE INDEX `ledger_entries_type_status_occurredAt_idx` ON `ledger_entries`(`type`, `status`, `occurredAt`);

-- AddForeignKey
ALTER TABLE `ledger_entries` ADD CONSTRAINT `ledger_entries_reversesId_fkey` FOREIGN KEY (`reversesId`) REFERENCES `ledger_entries`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

