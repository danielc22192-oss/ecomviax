import pg from "pg";

export type Pool = pg.Pool;
export type Cliente = pg.PoolClient;

export function crearPool(url: string): Pool {
  return new pg.Pool({ connectionString: url, max: 5 });
}

/** Ejecuta `fn` en UNA transacción con la empresa fijada solo para esa transacción (D04). */
export async function conEmpresa<T>(pool: Pool, empresa: string, fn: (c: Cliente) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query("select app.fijar_empresa($1)", [empresa]);
    const r = await fn(c);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback").catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}
