-- PIN login for staff devices, and fingerprint / Face ID keys.

-- AlterTable
ALTER TABLE `users` ADD COLUMN `pinFailedAttempts` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `pinSetAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `devices` ADD COLUMN `biometricKeyAddedAt` DATETIME(3) NULL,
    ADD COLUMN `biometricPublicKey` VARCHAR(255) NULL,
    ADD COLUMN `challengeExpiresAt` DATETIME(3) NULL,
    ADD COLUMN `challengeHash` CHAR(64) NULL;

