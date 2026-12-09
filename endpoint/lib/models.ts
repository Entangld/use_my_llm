import { pool } from './db';
import type { Provider } from './providers';

export async function modelExists(provider:Provider, model:string) {
 const result=await pool.query('SELECT 1 FROM uml_models WHERE provider=$1 AND model=$2',[provider,model]);
 return !!result.rowCount;
}
