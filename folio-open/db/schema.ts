import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
export const courses = sqliteTable("courses", {
  id: text().primaryKey(),
  secret: text().notNull(),
  created: integer().notNull(),
  title: text().notNull(),
  author: text().notNull(),
  lessons: text().notNull(),
});
