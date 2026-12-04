CREATE INDEX `Order_paymentStatus_createdAt_idx` ON `Order`(`paymentStatus`, `createdAt`);
CREATE INDEX `Payment_status_createdAt_idx` ON `Payment`(`status`, `createdAt`);
CREATE INDEX `RefundRecord_status_processedAt_idx` ON `RefundRecord`(`status`, `processedAt`);
CREATE INDEX `CouponRedemption_status_redeemedAt_idx` ON `CouponRedemption`(`status`, `redeemedAt`);
CREATE INDEX `Shipment_createdAt_status_idx` ON `Shipment`(`createdAt`, `status`);
