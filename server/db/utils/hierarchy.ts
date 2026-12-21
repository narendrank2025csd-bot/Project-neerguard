export interface AdminUnitNode {
  id: string;
  parentId: string | null;
  code: string;
}

/**
 * Validates that setting `newParentId` on `nodeId` does not introduce a cycle
 * inside the self-referencing administrative unit hierarchy.
 */
export function wouldCreateHierarchyCycle(
  nodes: readonly AdminUnitNode[],
  nodeId: string,
  newParentId: string | null,
): boolean {
  if (newParentId === null) {
    return false;
  }
  if (newParentId === nodeId) {
    return true;
  }

  const byId = new Map<string, AdminUnitNode>();
  for (const node of nodes) {
    byId.set(node.id, node);
  }

  const visited = new Set<string>([nodeId]);
  let cursor: string | null = newParentId;
  while (cursor !== null) {
    if (visited.has(cursor)) {
      return true;
    }
    visited.add(cursor);
    cursor = byId.get(cursor)?.parentId ?? null;
  }
  return false;
}

export function buildHierarchyPath(parentPath: string | null, code: string): string {
  const sanitizedCode = code.trim().toUpperCase();
  if (!sanitizedCode || sanitizedCode.includes('/')) {
    throw new Error(`Invalid administrative unit code for hierarchy path: ${code}`);
  }
  return parentPath ? `${parentPath}/${sanitizedCode}` : `/${sanitizedCode}`;
}
