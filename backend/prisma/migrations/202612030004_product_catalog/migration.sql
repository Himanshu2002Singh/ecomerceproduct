ALTER TABLE `Category`
  ADD COLUMN `parentId` VARCHAR(191) NULL,
  ADD COLUMN `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  ADD INDEX `Category_parentId_isActive_sortOrder_idx` (`parentId`, `isActive`, `sortOrder`),
  ADD CONSTRAINT `Category_parentId_fkey` FOREIGN KEY (`parentId`) REFERENCES `Category` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `Product`
  ADD COLUMN `searchKeywords` TEXT NULL,
  ADD COLUMN `specifications` JSON NULL;

ALTER TABLE `ProductImage`
  ADD COLUMN `isPrimary` BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE `Category`
  ALTER COLUMN `updatedAt` DROP DEFAULT;

UPDATE `ProductImage` image
JOIN (
  SELECT `productId`, MIN(`id`) AS `firstImageId`
  FROM `ProductImage`
  GROUP BY `productId`
) firstImage ON firstImage.`productId` = image.`productId` AND firstImage.`firstImageId` = image.`id`
SET image.`isPrimary` = true;
