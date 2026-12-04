ALTER TABLE `User`
  ADD COLUMN `sessionVersion` INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN `termsAcceptedAt` DATETIME(3) NULL;

ALTER TABLE `Address`
  ADD COLUMN `addressType` ENUM('HOME', 'OFFICE', 'OTHER') NOT NULL DEFAULT 'OTHER',
  ADD COLUMN `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);

ALTER TABLE `OrderItem`
  ADD COLUMN `imageUrl` VARCHAR(1000) NULL;

CREATE TABLE `PasswordResetToken` (
  `id` VARCHAR(191) NOT NULL,
  `userId` VARCHAR(191) NOT NULL,
  `tokenHash` CHAR(64) NOT NULL,
  `expiresAt` DATETIME(3) NOT NULL,
  `usedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `PasswordResetToken_tokenHash_key` (`tokenHash`),
  INDEX `PasswordResetToken_userId_expiresAt_idx` (`userId`, `expiresAt`),
  INDEX `PasswordResetToken_expiresAt_usedAt_idx` (`expiresAt`, `usedAt`),
  PRIMARY KEY (`id`),
  CONSTRAINT `PasswordResetToken_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
