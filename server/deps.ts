import type { AppConfig } from "./env";
import type { Sql } from "./db";

export interface Deps {
  sql: Sql;
  config: AppConfig;
}
