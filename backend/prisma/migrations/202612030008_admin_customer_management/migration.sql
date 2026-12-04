ALTER TABLE `User`
  ADD COLUMN `isActive` BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE `AdminActivityLog` (
  `id` VARCHAR(191) NOT NULL,
  `adminId` VARCHAR(191) NULL,
  `action` VARCHAR(80) NOT NULL,
  `targetType` VARCHAR(60) NOT NULL,
  `targetId` VARCHAR(191) NULL,
  `description` VARCHAR(500) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `AdminActivityLog_createdAt_idx` (`createdAt`),
  INDEX `AdminActivityLog_targetType_targetId_createdAt_idx` (`targetType`, `targetId`, `createdAt`),
  PRIMARY KEY (`id`),
  CONSTRAINT `AdminActivityLog_adminId_fkey` FOREIGN KEY (`adminId`) REFERENCES `User` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
