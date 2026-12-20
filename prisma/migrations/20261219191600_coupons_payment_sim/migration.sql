-- CreateTable
CREATE TABLE "Coupon" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "type" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "minSubtotal" INTEGER NOT NULL DEFAULT 0,
    "maxDiscount" INTEGER,
    "expiresAt" DATETIME,
    "usageLimit" INTEGER,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "CouponRedemption" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "couponId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "userId" TEXT,
    "amount" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CouponRedemption_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "Coupon" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CouponRedemption_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Coupon_code_key" ON "Coupon"("code");

-- CreateIndex
CREATE INDEX "Coupon_isActive_idx" ON "Coupon"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "CouponRedemption_orderId_key" ON "CouponRedemption"("orderId");

-- CreateIndex
CREATE INDEX "CouponRedemption_couponId_idx" ON "CouponRedemption"("couponId");

-- =====================================================================
-- Data-integrity CHECK constraints for the new commerce tables
-- (same trigger pattern as the init migration — SQLite cannot ALTER
-- TABLE ... ADD CONSTRAINT, so CHECKs are enforced via triggers)
-- =====================================================================

CREATE TRIGGER IF NOT EXISTS "coupon_type_check" BEFORE INSERT ON "Coupon"
WHEN NEW."type" NOT IN ('PERCENT', 'FIXED')
BEGIN SELECT RAISE(ABORT, 'Coupon.type must be PERCENT or FIXED'); END;
CREATE TRIGGER IF NOT EXISTS "coupon_type_check_update" BEFORE UPDATE ON "Coupon"
WHEN NEW."type" NOT IN ('PERCENT', 'FIXED')
BEGIN SELECT RAISE(ABORT, 'Coupon.type must be PERCENT or FIXED'); END;

CREATE TRIGGER IF NOT EXISTS "coupon_value_check" BEFORE INSERT ON "Coupon"
WHEN (NEW."type" = 'PERCENT' AND (NEW."value" < 1 OR NEW."value" > 100))
  OR (NEW."type" = 'FIXED' AND NEW."value" < 1)
BEGIN SELECT RAISE(ABORT, 'Coupon.value invalid for its type'); END;

CREATE TRIGGER IF NOT EXISTS "coupon_min_subtotal_check" BEFORE INSERT ON "Coupon"
WHEN NEW."minSubtotal" < 0 OR (NEW."maxDiscount" IS NOT NULL AND NEW."maxDiscount" < 1)
  OR (NEW."usageLimit" IS NOT NULL AND NEW."usageLimit" < 1) OR NEW."usedCount" < 0
BEGIN SELECT RAISE(ABORT, 'Coupon limits must be positive'); END;

CREATE TRIGGER IF NOT EXISTS "redemption_amount_check" BEFORE INSERT ON "CouponRedemption"
WHEN NEW."amount" < 0
BEGIN SELECT RAISE(ABORT, 'CouponRedemption.amount must be >= 0'); END;

-- Payment.method: COD (cash on delivery) | SIM_CARD (clearly-labeled
-- simulated online card payment — NO real gateway, NO real money)
CREATE TRIGGER IF NOT EXISTS "payment_method_check" BEFORE INSERT ON "Payment"
WHEN NEW."method" NOT IN ('COD', 'SIM_CARD')
BEGIN SELECT RAISE(ABORT, 'Payment.method must be COD or SIM_CARD'); END;
CREATE TRIGGER IF NOT EXISTS "payment_method_check_update" BEFORE UPDATE ON "Payment"
WHEN NEW."method" NOT IN ('COD', 'SIM_CARD')
BEGIN SELECT RAISE(ABORT, 'Payment.method must be COD or SIM_CARD'); END;
