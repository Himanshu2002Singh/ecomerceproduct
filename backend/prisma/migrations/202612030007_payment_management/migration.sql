ALTER TABLE `Order`
  MODIFY COLUMN `paymentStatus` ENUM('PENDING', 'AUTHORIZED', 'PAID', 'FAILED', 'PARTIALLY_REFUNDED', 'REFUNDED') NOT NULL DEFAULT 'PENDING';

ALTER TABLE `Payment`
  ADD COLUMN `gateway` VARCHAR(30) NOT NULL DEFAULT 'RAZORPAY',
  ADD COLUMN `currency` VARCHAR(3) NOT NULL DEFAULT 'INR',
  ADD COLUMN `method` VARCHAR(40) NULL,
  ADD COLUMN `refundedCents` INTEGER NOT NULL DEFAULT 0,
  MODIFY COLUMN `status` ENUM('PENDING', 'AUTHORIZED', 'PAID', 'FAILED', 'PARTIALLY_REFUNDED', 'REFUNDED') NOT NULL DEFAULT 'PENDING';

UPDATE `Payment` AS p JOIN `Order` AS o ON o.id = p.orderId
  SET p.gateway = IF(o.paymentMethod = 'COD', 'COD', 'RAZORPAY'), p.method = o.paymentMethod;

CREATE TABLE `PaymentTransaction` (
  `id` VARCHAR(191) NOT NULL,
  `paymentId` VARCHAR(191) NOT NULL,
  `gateway` VARCHAR(30) NOT NULL DEFAULT 'RAZORPAY',
  `type` VARCHAR(40) NOT NULL,
  `status` VARCHAR(24) NOT NULL,
  `amountCents` INTEGER NOT NULL,
  `currency` VARCHAR(3) NOT NULL DEFAULT 'INR',
  `gatewayOrderId` VARCHAR(120) NULL,
  `gatewayPaymentId` VARCHAR(120) NULL,
  `gatewayRefundId` VARCHAR(120) NULL,
  `idempotencyKey` VARCHAR(120) NULL,
  `sourceEventId` VARCHAR(191) NULL,
  `responseReference` JSON NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `PaymentTransaction_paymentId_createdAt_idx` (`paymentId`, `createdAt`),
  INDEX `PaymentTransaction_gatewayOrderId_idx` (`gatewayOrderId`),
  INDEX `PaymentTransaction_gatewayPaymentId_idx` (`gatewayPaymentId`),
  UNIQUE INDEX `PaymentTransaction_gatewayPaymentId_type_key` (`gatewayPaymentId`, `type`),
  UNIQUE INDEX `PaymentTransaction_idempotencyKey_key` (`idempotencyKey`),
  UNIQUE INDEX `PaymentTransaction_sourceEventId_key` (`sourceEventId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `PaymentTransaction_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `Payment` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `RefundRecord` (
  `id` VARCHAR(191) NOT NULL,
  `paymentId` VARCHAR(191) NOT NULL,
  `orderId` VARCHAR(191) NOT NULL,
  `gatewayPaymentId` VARCHAR(120) NOT NULL,
  `gatewayRefundId` VARCHAR(120) NULL,
  `amountCents` INTEGER NOT NULL,
  `currency` VARCHAR(3) NOT NULL DEFAULT 'INR',
  `reason` VARCHAR(500) NOT NULL,
  `status` VARCHAR(24) NOT NULL DEFAULT 'PENDING',
  `idempotencyKey` VARCHAR(120) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  `processedAt` DATETIME(3) NULL,
  INDEX `RefundRecord_paymentId_status_createdAt_idx` (`paymentId`, `status`, `createdAt`),
  INDEX `RefundRecord_orderId_createdAt_idx` (`orderId`, `createdAt`),
  UNIQUE INDEX `RefundRecord_gatewayRefundId_key` (`gatewayRefundId`),
  UNIQUE INDEX `RefundRecord_idempotencyKey_key` (`idempotencyKey`),
  PRIMARY KEY (`id`),
  CONSTRAINT `RefundRecord_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `Payment` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `RefundRecord_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `WebhookEvent` (
  `id` VARCHAR(191) NOT NULL,
  `gateway` VARCHAR(30) NOT NULL DEFAULT 'RAZORPAY',
  `eventId` VARCHAR(191) NOT NULL,
  `eventType` VARCHAR(100) NOT NULL,
  `processingStatus` VARCHAR(24) NOT NULL DEFAULT 'RECEIVED',
  `gatewayOrderId` VARCHAR(120) NULL,
  `gatewayPaymentId` VARCHAR(120) NULL,
  `gatewayRefundId` VARCHAR(120) NULL,
  `lastError` VARCHAR(500) NULL,
  `receivedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `processingStartedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `processedAt` DATETIME(3) NULL,
  INDEX `WebhookEvent_processingStatus_receivedAt_idx` (`processingStatus`, `receivedAt`),
  INDEX `WebhookEvent_eventType_receivedAt_idx` (`eventType`, `receivedAt`),
  UNIQUE INDEX `WebhookEvent_eventId_key` (`eventId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
