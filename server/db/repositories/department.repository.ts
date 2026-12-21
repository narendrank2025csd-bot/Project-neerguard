import { asc, eq } from 'drizzle-orm';
import { wrapDatabaseError } from '../errors.ts';
import { departments } from '../schema/identity.ts';
import type { DbOrTx } from './audit.repository.ts';

export async function listActiveDepartments(db: DbOrTx) {
  try {
    return await db
      .select()
      .from(departments)
      .where(eq(departments.isActive, true))
      .orderBy(asc(departments.code));
  } catch (error) {
    throw wrapDatabaseError(error, 'Failed to list departments');
  }
}

export async function findDepartmentById(db: DbOrTx, departmentId: string) {
  try {
    const [row] = await db
      .select()
      .from(departments)
      .where(eq(departments.id, departmentId))
      .limit(1);
    return row ?? null;
  } catch (error) {
    throw wrapDatabaseError(error, 'Failed to load department');
  }
}
