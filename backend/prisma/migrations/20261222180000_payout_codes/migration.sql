-- Withdrawal payouts need a code from the saver's phone. Payouts are always
-- cash at the office, so the payout method and bank reference go.

-- AlterTable
ALTER TABLE `otp_codes` ADD COLUMN `subjectId` CHAR(36) NULL,
    MODIFY `purpose` ENUM('PHONE_VERIFICATION', 'PASSWORD_RESET', 'WITHDRAWAL_PAYOUT') NOT NULL;

-- AlterTable
ALTER TABLE `withdrawal_requests` DROP COLUMN `payoutMethod`,
    DROP COLUMN `payoutReference`,
    ADD COLUMN `payoutCodeSkipReason` VARCHAR(255) NULL,
    ADD COLUMN `payoutOtpId` CHAR(36) NULL;
