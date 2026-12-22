-- Cash reconciliation.
--
-- collections.currencyCode: copied from the account so cash in hand can be
-- totalled per Admin and currency without joining accounts. Added as NULL,
-- filled from each collection's account, then made NOT NULL, so databases
-- that already hold collections migrate cleanly.
--
-- agent_daily_summaries: the Admin's own note and when they submitted.

-- AlterTable
ALTER TABLE `collections` ADD COLUMN `currencyCode` CHAR(3) NULL;

-- Backfill
UPDATE `collections` c
    JOIN `accounts` a ON a.`id` = c.`accountId`
    SET c.`currencyCode` = a.`currencyCode`;

-- AlterTable
ALTER TABLE `collections` MODIFY `currencyCode` CHAR(3) NOT NULL;

-- AlterTable
ALTER TABLE `agent_daily_summaries` ADD COLUMN `agentNote` VARCHAR(255) NULL,
    ADD COLUMN `submittedAt` DATETIME(3) NULL;

-- CreateIndex
CREATE INDEX `collections_agentId_currencyCode_collectedAt_idx` ON `collections`(`agentId`, `currencyCode`, `collectedAt`);

-- AddForeignKey
ALTER TABLE `collections` ADD CONSTRAINT `collections_currencyCode_fkey` FOREIGN KEY (`currencyCode`) REFERENCES `currencies`(`code`) ON DELETE RESTRICT ON UPDATE CASCADE;
