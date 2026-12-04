ALTER TABLE `ProductVariant` ADD COLUMN `weightGrams` INTEGER NULL;

CREATE TABLE `ShippingMethod` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(40) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `description` VARCHAR(500) NULL,
    `calculationType` ENUM('FLAT_RATE','FREE_SHIPPING','MINIMUM_ORDER_FREE','LOCATION_BASED','WEIGHT_BASED') NOT NULL DEFAULT 'FLAT_RATE',
    `baseChargeCents` INTEGER NOT NULL DEFAULT 0,
    `minimumDeliveryDays` INTEGER NOT NULL DEFAULT 1,
    `maximumDeliveryDays` INTEGER NOT NULL DEFAULT 5,
    `isDefault` BOOLEAN NOT NULL DEFAULT false,
    `codEnabled` BOOLEAN NOT NULL DEFAULT false,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    UNIQUE INDEX `ShippingMethod_code_key`(`code`),
    INDEX `ShippingMethod_isActive_isDefault_idx`(`isActive`,`isDefault`),
    INDEX `ShippingMethod_calculationType_isActive_idx`(`calculationType`,`isActive`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO `ShippingMethod` (`id`,`code`,`name`,`description`,`calculationType`,`baseChargeCents`,`minimumDeliveryDays`,`maximumDeliveryDays`,`isDefault`,`isActive`,`createdAt`,`updatedAt`)
VALUES ('fge_standard_delivery_v1','STANDARD','Standard Delivery','Existing serviceable shipping zones continue to determine the destination charge.','LOCATION_BASED',0,2,7,true,true,true,NOW(3),NOW(3));

CREATE TABLE `ShippingRate` (
    `id` VARCHAR(191) NOT NULL,
    `shippingMethodId` VARCHAR(191) NOT NULL,
    `country` VARCHAR(100) NULL,
    `state` VARCHAR(120) NULL,
    `city` VARCHAR(120) NULL,
    `postalPrefix` VARCHAR(24) NULL,
    `minimumOrderCents` INTEGER NULL,
    `maximumOrderCents` INTEGER NULL,
    `minimumWeightGrams` INTEGER NULL,
    `maximumWeightGrams` INTEGER NULL,
    `shippingCents` INTEGER NOT NULL,
    `freeShippingOverCents` INTEGER NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    INDEX `ShippingRate_shippingMethodId_isActive_country_state_postalPrefix_idx`(`shippingMethodId`,`isActive`,`country`,`state`,`postalPrefix`),
    INDEX `ShippingRate_minimumOrderCents_maximumOrderCents_idx`(`minimumOrderCents`,`maximumOrderCents`),
    INDEX `ShippingRate_minimumWeightGrams_maximumWeightGrams_idx`(`minimumWeightGrams`,`maximumWeightGrams`),
    PRIMARY KEY (`id`),
    CONSTRAINT `ShippingRate_shippingMethodId_fkey` FOREIGN KEY (`shippingMethodId`) REFERENCES `ShippingMethod`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ServiceableLocation` (
    `id` VARCHAR(191) NOT NULL,
    `shippingMethodId` VARCHAR(191) NULL,
    `country` VARCHAR(100) NOT NULL,
    `state` VARCHAR(120) NULL,
    `city` VARCHAR(120) NULL,
    `postalCode` VARCHAR(24) NULL,
    `isServiceable` BOOLEAN NOT NULL DEFAULT true,
    `shippingCents` INTEGER NULL,
    `minimumDeliveryDays` INTEGER NULL,
    `maximumDeliveryDays` INTEGER NULL,
    `notes` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    INDEX `ServiceableLocation_country_state_city_postalCode_isServiceable_idx`(`country`,`state`,`city`,`postalCode`,`isServiceable`),
    INDEX `ServiceableLocation_shippingMethodId_isServiceable_idx`(`shippingMethodId`,`isServiceable`),
    PRIMARY KEY (`id`),
    CONSTRAINT `ServiceableLocation_shippingMethodId_fkey` FOREIGN KEY (`shippingMethodId`) REFERENCES `ShippingMethod`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `Shipment` (
    `id` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `customerId` VARCHAR(191) NOT NULL,
    `shippingMethodId` VARCHAR(191) NULL,
    `status` ENUM('PENDING','PROCESSING','READY_FOR_DISPATCH','SHIPPED','IN_TRANSIT','OUT_FOR_DELIVERY','DELIVERED','DELIVERY_FAILED','RETURNED','CANCELLED') NOT NULL DEFAULT 'PENDING',
    `methodNameSnapshot` VARCHAR(120) NOT NULL,
    `courierProvider` VARCHAR(120) NULL,
    `trackingNumber` VARCHAR(160) NULL,
    `shippingChargeCents` INTEGER NOT NULL,
    `shipmentWeightGrams` INTEGER NULL,
    `shippedAt` DATETIME(3) NULL,
    `expectedDeliveryAt` DATETIME(3) NULL,
    `actualDeliveredAt` DATETIME(3) NULL,
    `internalNotes` TEXT NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    UNIQUE INDEX `Shipment_orderId_key`(`orderId`),
    UNIQUE INDEX `Shipment_trackingNumber_key`(`trackingNumber`),
    INDEX `Shipment_status_createdAt_idx`(`status`,`createdAt`),
    INDEX `Shipment_customerId_createdAt_idx`(`customerId`,`createdAt`),
    INDEX `Shipment_courierProvider_trackingNumber_idx`(`courierProvider`,`trackingNumber`),
    INDEX `Shipment_shippedAt_expectedDeliveryAt_idx`(`shippedAt`,`expectedDeliveryAt`),
    PRIMARY KEY (`id`),
    CONSTRAINT `Shipment_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `Shipment_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `Shipment_shippingMethodId_fkey` FOREIGN KEY (`shippingMethodId`) REFERENCES `ShippingMethod`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT `Shipment_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ShipmentStatusHistory` (
    `id` VARCHAR(191) NOT NULL,
    `shipmentId` VARCHAR(191) NOT NULL,
    `previousStatus` ENUM('PENDING','PROCESSING','READY_FOR_DISPATCH','SHIPPED','IN_TRANSIT','OUT_FOR_DELIVERY','DELIVERED','DELIVERY_FAILED','RETURNED','CANCELLED') NULL,
    `status` ENUM('PENDING','PROCESSING','READY_FOR_DISPATCH','SHIPPED','IN_TRANSIT','OUT_FOR_DELIVERY','DELIVERED','DELIVERY_FAILED','RETURNED','CANCELLED') NOT NULL,
    `description` VARCHAR(500) NULL,
    `updatedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX `ShipmentStatusHistory_shipmentId_createdAt_idx`(`shipmentId`,`createdAt`),
    PRIMARY KEY (`id`),
    CONSTRAINT `ShipmentStatusHistory_shipmentId_fkey` FOREIGN KEY (`shipmentId`) REFERENCES `Shipment`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `ShipmentStatusHistory_updatedById_fkey` FOREIGN KEY (`updatedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Order`
    ADD COLUMN `shippingMethodId` VARCHAR(191) NULL,
    ADD COLUMN `shippingMethodNameSnapshot` VARCHAR(120) NULL,
    ADD INDEX `Order_shippingMethodId_idx`(`shippingMethodId`),
    ADD CONSTRAINT `Order_shippingMethodId_fkey` FOREIGN KEY (`shippingMethodId`) REFERENCES `ShippingMethod`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE `Order`
SET `shippingMethodId` = 'fge_standard_delivery_v1',
    `shippingMethodNameSnapshot` = CASE WHEN `shippingMethod` = 'STANDARD' THEN 'Standard Delivery' ELSE `shippingMethod` END
WHERE `shippingMethod` = 'STANDARD';
