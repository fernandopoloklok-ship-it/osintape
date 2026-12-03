declare module "sql.js/dist/sql-wasm-inline.js" {
  export interface SqlJsDatabase {
    run(sql: string, params?: unknown[]): SqlJsDatabase;
    exec(sql: string, params?: unknown[]): Array<{ columns: string[]; values: unknown[][] }>;
    export(): Uint8Array;
    close(): void;
  }
  export interface SqlJsStatic {
    Database: new (data?: ArrayLike<number>) => SqlJsDatabase;
  }
  export default function initSqlJs(opts?: {
    locateFile?: (file: string) => string;
  }): Promise<SqlJsStatic>;
}
