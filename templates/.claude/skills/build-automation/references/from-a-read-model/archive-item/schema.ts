import { index, pgTable, uuid } from "drizzle-orm/pg-core"

export const archiveItemCarts = pgTable(
  "archive_item_carts",
  {
    itemId: uuid("item_id").primaryKey(),
    aggregateId: uuid("aggregate_id").notNull(),
    productId: uuid("product_id").notNull(),
  },
  (t) => [index("archive_item_carts_product").on(t.productId), index("archive_item_carts_cart").on(t.aggregateId)],
)
