ALTER TABLE `Cart`
  MODIFY `userId` VARCHAR(191) NULL,
  ADD COLUMN `guestSessionHash` CHAR(64) NULL,
  ADD COLUMN `status` ENUM('ACTIVE', 'MERGED', 'EXPIRED') NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN `expiresAt` DATETIME(3) NULL,
  ADD COLUMN `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  ADD UNIQUE INDEX `Cart_guestSessionHash_key` (`guestSessionHash`),
  ADD INDEX `Cart_status_expiresAt_idx` (`status`, `expiresAt`);
