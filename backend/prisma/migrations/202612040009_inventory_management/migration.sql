CREATE TABLE `InventoryMovement` (
    `id` VARCHAR(191) NOT NULL,
    `inventoryId` VARCHAR(191) NOT NULL,
    `type` ENUM('STOCK_ADDITION','STOCK_REDUCTION','ORDER_RESERVATION','ORDER_DEDUCTION','ORDER_CANCELLATION_RELEASE','RESERVATION_EXPIRED','RETURN_RESTOCK','INVENTORY_CORRECTION') NOT NULL,
    `productName` VARCHAR(180) NOT NULL,
    `sku` VARCHAR(100) NOT NULL,
    `quantityChange` INTEGER NOT NULL,
    `previousQuantity` INTEGER NOT NULL,
    `updatedQuantity` INTEGER NOT NULL,
    `previousReservedQuantity` INTEGER NOT NULL DEFAULT 0,
    `updatedReservedQuantity` INTEGER NOT NULL DEFAULT 0,
    `referenceType` VARCHAR(40) NULL,
    `referenceId` VARCHAR(191) NULL,
    `reason` VARCHAR(200) NOT NULL,
    `notes` VARCHAR(1000) NULL,
    `performedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX `InventoryMovement_inventoryId_createdAt_idx`(`inventoryId`, `createdAt`),
    INDEX `InventoryMovement_type_createdAt_idx`(`type`, `createdAt`),
    INDEX `InventoryMovement_referenceType_referenceId_idx`(`referenceType`, `referenceId`),
    INDEX `InventoryMovement_performedById_createdAt_idx`(`performedById`, `createdAt`),
    PRIMARY KEY (`id`),
    CONSTRAINT `InventoryMovement_inventoryId_fkey` FOREIGN KEY (`inventoryId`) REFERENCES `Inventory`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `InventoryMovement_performedById_fkey` FOREIGN KEY (`performedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `InventoryReservation` (
    `id` VARCHAR(191) NOT NULL,
    `variantId` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `quantity` INTEGER NOT NULL,
    `status` ENUM('ACTIVE','CONFIRMED','RELEASED','EXPIRED','CANCELLED') NOT NULL DEFAULT 'ACTIVE',
    `expiresAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    UNIQUE INDEX `InventoryReservation_orderId_variantId_key`(`orderId`, `variantId`),
    INDEX `InventoryReservation_variantId_status_idx`(`variantId`, `status`),
    INDEX `InventoryReservation_status_expiresAt_idx`(`status`, `expiresAt`),
    INDEX `InventoryReservation_orderId_status_idx`(`orderId`, `status`),
    PRIMARY KEY (`id`),
    CONSTRAINT `InventoryReservation_variantId_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `InventoryReservation_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `InventoryAlert` (
    `id` VARCHAR(191) NOT NULL,
    `variantId` VARCHAR(191) NOT NULL,
    `condition` ENUM('LOW_STOCK','OUT_OF_STOCK') NOT NULL,
    `status` ENUM('ACTIVE','ACKNOWLEDGED','RESOLVED') NOT NULL DEFAULT 'ACTIVE',
    `acknowledgedAt` DATETIME(3) NULL,
    `resolvedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    UNIQUE INDEX `InventoryAlert_variantId_condition_key`(`variantId`, `condition`),
    INDEX `InventoryAlert_status_condition_updatedAt_idx`(`status`, `condition`, `updatedAt`),
    PRIMARY KEY (`id`),
    CONSTRAINT `InventoryAlert_variantId_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Existing checkout deducted physical quantity immediately. Convert still-pending orders
-- into reservations while restoring the deducted units to physical stock, preserving availability.
INSERT INTO `InventoryReservation` (`id`,`variantId`,`orderId`,`quantity`,`status`,`expiresAt`,`createdAt`,`updatedAt`)
SELECT CONCAT('legacy_',REPLACE(UUID(),'-','')), oi.`variantId`, o.`id`, SUM(oi.`quantity`), 'ACTIVE',
       DATE_ADD(NOW(3), INTERVAL 30 MINUTE), NOW(3), NOW(3)
FROM `OrderItem` oi
INNER JOIN `Order` o ON o.`id`=oi.`orderId`
WHERE oi.`variantId` IS NOT NULL AND o.`status`='PENDING' AND o.`paymentStatus` IN ('PENDING','AUTHORIZED','FAILED')
GROUP BY oi.`variantId`, o.`id`;

UPDATE `Inventory` i
INNER JOIN (
    SELECT oi.`variantId`, SUM(oi.`quantity`) AS `reservedUnits`
    FROM `OrderItem` oi
    INNER JOIN `Order` o ON o.`id`=oi.`orderId`
    WHERE oi.`variantId` IS NOT NULL AND o.`status`='PENDING' AND o.`paymentStatus` IN ('PENDING','AUTHORIZED','FAILED')
    GROUP BY oi.`variantId`
) pending ON pending.`variantId`=i.`variantId`
SET i.`quantity`=i.`quantity`+pending.`reservedUnits`,
    i.`reservedQuantity`=i.`reservedQuantity`+pending.`reservedUnits`,
    i.`updatedAt`=NOW(3);

-- Preserve reservation records for existing confirmed orders so cancellation does not deduct twice.
INSERT INTO `InventoryReservation` (`id`,`variantId`,`orderId`,`quantity`,`status`,`expiresAt`,`createdAt`,`updatedAt`)
SELECT CONCAT('legacy_',REPLACE(UUID(),'-','')), oi.`variantId`, o.`id`, SUM(oi.`quantity`), 'CONFIRMED', NULL, NOW(3), NOW(3)
FROM `OrderItem` oi
INNER JOIN `Order` o ON o.`id`=oi.`orderId`
WHERE oi.`variantId` IS NOT NULL AND o.`status` NOT IN ('PENDING','CANCELLED')
GROUP BY oi.`variantId`, o.`id`;
