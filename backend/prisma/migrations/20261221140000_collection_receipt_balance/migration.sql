-- Keep the balance printed on each collection receipt, so a reprint matches
-- the original. Collections were never recorded before this, so the table is
-- empty and the NOT NULL column needs no default.

-- AlterTable
ALTER TABLE `collections` ADD COLUMN `balanceAfter` DECIMAL(18, 2) NOT NULL;

