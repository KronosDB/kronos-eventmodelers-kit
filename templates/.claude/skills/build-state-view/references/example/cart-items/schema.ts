import { doublePrecision, index, pgTable, text, uuid } from "drizzle-orm/pg-core"

export const cartItems = pgTable(
  "cart_items",
  {
    itemId: uuid("item_id").primaryKey(),
    aggregateId: uuid("aggregate_id").notNull(),
    productId: uuid("product_id").notNull(),
    description: text("description").notNull(),
    image: text("image").notNull(),
    price: doublePrecision("price").notNull(),
  },
  (t) => [index("cart_items_cart").on(t.aggregateId)],
)
