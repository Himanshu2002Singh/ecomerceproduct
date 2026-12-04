CREATE TABLE `Promotion` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(180) NOT NULL,
    `description` TEXT NULL,
    `internalNotes` TEXT NULL,
    `type` ENUM('COUPON','AUTOMATIC') NOT NULL,
    `discountType` ENUM('PERCENT','FIXED','FREE_SHIPPING') NOT NULL,
    `value` INTEGER NOT NULL DEFAULT 0,
    `maximumDiscountCents` INTEGER NULL,
    `minimumOrderCents` INTEGER NOT NULL DEFAULT 0,
    `minimumQuantity` INTEGER NOT NULL DEFAULT 0,
    `startsAt` DATETIME(3) NULL,
    `expiresAt` DATETIME(3) NULL,
    `maximumRedemptions` INTEGER NULL,
    `maximumPerCustomer` INTEGER NULL,
    `firstOrderOnly` BOOLEAN NOT NULL DEFAULT false,
    `allowStacking` BOOLEAN NOT NULL DEFAULT false,
    `status` ENUM('DRAFT','SCHEDULED','ACTIVE','PAUSED','EXPIRED') NOT NULL DEFAULT 'DRAFT',
    `usageCount` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    INDEX `Promotion_status_startsAt_expiresAt_idx`(`status`,`startsAt`,`expiresAt`),
    INDEX `Promotion_type_status_idx`(`type`,`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Coupon` ADD COLUMN `promotionId` VARCHAR(191) NULL;

INSERT INTO `Promotion` (`id`,`name`,`type`,`discountType`,`value`,`minimumOrderCents`,`startsAt`,`expiresAt`,`maximumRedemptions`,`status`,`usageCount`,`createdAt`,`updatedAt`)
SELECT CONCAT('legacy_',c.`id`), CONCAT('Legacy coupon ',c.`code`), 'COUPON',
       CASE WHEN c.`discountType`='PERCENT' THEN 'PERCENT' ELSE 'FIXED' END,
       c.`value`,c.`minimumOrderCents`,c.`startsAt`,c.`expiresAt`,c.`maximumUses`,
       CASE WHEN c.`expiresAt` IS NOT NULL AND c.`expiresAt` < NOW(3) THEN 'EXPIRED'
            WHEN c.`startsAt` IS NOT NULL AND c.`startsAt` > NOW(3) THEN 'SCHEDULED'
            WHEN c.`isActive`=1 THEN 'ACTIVE' ELSE 'PAUSED' END,
       c.`usesCount`,c.`createdAt`,NOW(3)
FROM `Coupon` c;

UPDATE `Coupon` SET `promotionId`=CONCAT('legacy_',`id`);
CREATE INDEX `Coupon_promotionId_idx` ON `Coupon`(`promotionId`);
ALTER TABLE `Coupon` ADD CONSTRAINT `Coupon_promotionId_fkey` FOREIGN KEY (`promotionId`) REFERENCES `Promotion`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE `PromotionProductRule` (
    `id` VARCHAR(191) NOT NULL,
    `promotionId` VARCHAR(191) NOT NULL,
    `productId` VARCHAR(191) NOT NULL,
    `kind` ENUM('INCLUDE','EXCLUDE') NOT NULL,
    UNIQUE INDEX `PromotionProductRule_promotionId_productId_kind_key`(`promotionId`,`productId`,`kind`),
    INDEX `PromotionProductRule_productId_kind_idx`(`productId`,`kind`),
    PRIMARY KEY (`id`),
    CONSTRAINT `PromotionProductRule_promotionId_fkey` FOREIGN KEY (`promotionId`) REFERENCES `Promotion`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `PromotionProductRule_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `PromotionCategoryRule` (
    `id` VARCHAR(191) NOT NULL,
    `promotionId` VARCHAR(191) NOT NULL,
    `categoryId` VARCHAR(191) NOT NULL,
    `kind` ENUM('INCLUDE','EXCLUDE') NOT NULL,
    UNIQUE INDEX `PromotionCategoryRule_promotionId_categoryId_kind_key`(`promotionId`,`categoryId`,`kind`),
    INDEX `PromotionCategoryRule_categoryId_kind_idx`(`categoryId`,`kind`),
    PRIMARY KEY (`id`),
    CONSTRAINT `PromotionCategoryRule_promotionId_fkey` FOREIGN KEY (`promotionId`) REFERENCES `Promotion`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `PromotionCategoryRule_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `Category`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `CouponRedemption` (
    `id` VARCHAR(191) NOT NULL,
    `promotionId` VARCHAR(191) NOT NULL,
    `couponId` VARCHAR(191) NULL,
    `customerId` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `discountCents` INTEGER NOT NULL,
    `status` ENUM('RESERVED','REDEEMED','REVERSED') NOT NULL DEFAULT 'RESERVED',
    `redeemedAt` DATETIME(3) NULL,
    `reversedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE INDEX `CouponRedemption_orderId_key`(`orderId`),
    INDEX `CouponRedemption_promotionId_status_createdAt_idx`(`promotionId`,`status`,`createdAt`),
    INDEX `CouponRedemption_promotionId_customerId_status_idx`(`promotionId`,`customerId`,`status`),
    INDEX `CouponRedemption_couponId_status_idx`(`couponId`,`status`),
    PRIMARY KEY (`id`),
    CONSTRAINT `CouponRedemption_promotionId_fkey` FOREIGN KEY (`promotionId`) REFERENCES `Promotion`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `CouponRedemption_couponId_fkey` FOREIGN KEY (`couponId`) REFERENCES `Coupon`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT `CouponRedemption_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `CouponRedemption_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Order`
    ADD COLUMN `promotionId` VARCHAR(191) NULL,
    ADD COLUMN `promotionNameSnapshot` VARCHAR(180) NULL,
    ADD COLUMN `promotionDiscountTypeSnapshot` ENUM('PERCENT','FIXED','FREE_SHIPPING') NULL,
    ADD COLUMN `promotionDiscountValueSnapshot` INTEGER NULL,
    ADD COLUMN `promotionDiscountCents` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `promotionDetails` JSON NULL,
    ADD INDEX `Order_promotionId_idx`(`promotionId`),
    ADD CONSTRAINT `Order_promotionId_fkey` FOREIGN KEY (`promotionId`) REFERENCES `Promotion`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `OrderItem` ADD COLUMN `promotionDiscountCents` INTEGER NOT NULL DEFAULT 0;

-- Preserve coupons already attached to historical orders before the module is enabled.
UPDATE `Order` o
INNER JOIN `Coupon` c ON c.`code` = o.`couponCode`
INNER JOIN `Promotion` p ON p.`id` = c.`promotionId`
SET o.`promotionId` = p.`id`,
    o.`promotionNameSnapshot` = p.`name`,
    o.`promotionDiscountTypeSnapshot` = p.`discountType`,
    o.`promotionDiscountValueSnapshot` = p.`value`,
    o.`promotionDiscountCents` = GREATEST(0, o.`discountCents` - COALESCE((SELECT SUM(oi.`discountCents`) FROM `OrderItem` oi WHERE oi.`orderId` = o.`id`), 0)),
    o.`promotionDetails` = JSON_OBJECT(
        'couponCode', c.`code`,
        'discountType', p.`discountType`,
        'discountValue', p.`value`,
        'items', (SELECT JSON_ARRAYAGG(JSON_OBJECT('productName', oi.`productName`, 'sku', oi.`sku`, 'quantity', oi.`quantity`)) FROM `OrderItem` oi WHERE oi.`orderId` = o.`id`)
    );

INSERT INTO `CouponRedemption` (`id`,`promotionId`,`couponId`,`customerId`,`orderId`,`discountCents`,`status`,`redeemedAt`,`reversedAt`,`createdAt`)
SELECT CONCAT('legacy_redemption_', o.`id`), p.`id`, c.`id`, o.`userId`, o.`id`,
       GREATEST(0, o.`discountCents` - COALESCE((SELECT SUM(oi.`discountCents`) FROM `OrderItem` oi WHERE oi.`orderId` = o.`id`), 0)),
       CASE WHEN o.`status` IN ('CANCELLED','REFUNDED') OR o.`paymentStatus` = 'FAILED' THEN 'REVERSED'
            WHEN o.`paymentMethod` = 'COD' OR o.`paymentStatus` IN ('PAID','PARTIALLY_REFUNDED','REFUNDED') THEN 'REDEEMED'
            ELSE 'RESERVED' END,
       CASE WHEN o.`status` IN ('CANCELLED','REFUNDED') OR o.`paymentStatus` = 'FAILED' THEN NULL
            WHEN o.`paymentMethod` = 'COD' OR o.`paymentStatus` IN ('PAID','PARTIALLY_REFUNDED','REFUNDED') THEN o.`createdAt` ELSE NULL END,
       CASE WHEN o.`status` IN ('CANCELLED','REFUNDED') OR o.`paymentStatus` = 'FAILED' THEN o.`updatedAt` ELSE NULL END,
       o.`createdAt`
FROM `Order` o
INNER JOIN `Coupon` c ON c.`code` = o.`couponCode`
INNER JOIN `Promotion` p ON p.`id` = c.`promotionId`;
