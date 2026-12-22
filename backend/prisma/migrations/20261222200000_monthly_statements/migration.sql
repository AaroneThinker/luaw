-- Monthly statements sent to savers on the 1st: one row per account and month.

-- CreateTable
CREATE TABLE `statement_sends` (
    `id` CHAR(36) NOT NULL,
    `accountId` CHAR(36) NOT NULL,
    `month` CHAR(7) NOT NULL,
    `closingBalance` DECIMAL(18, 2) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `statement_sends_month_idx`(`month`),
    UNIQUE INDEX `statement_sends_accountId_month_key`(`accountId`, `month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `statement_sends` ADD CONSTRAINT `statement_sends_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `accounts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

