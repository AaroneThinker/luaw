-- Withdrawals are paid out at the office, never from an Admin's cash in hand.

-- AlterTable
ALTER TABLE `withdrawal_requests` DROP COLUMN `fromCashInHand`;
