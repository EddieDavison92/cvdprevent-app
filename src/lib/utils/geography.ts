import type { Area } from '@/lib/api/types';

export interface GeographyNode {
  code: string;
  name: string;
  levelId: number;
  parent?: GeographyNode;
  children: GeographyNode[];
}

/** Returns the first current parent, skipping legacy hierarchy IDs from the API. */
export function findKnownParentArea(area: Area, areaById: Map<number, Area>): Area | undefined {
  for (const parentId of area.Parents) {
    const parent = areaById.get(parentId);
    if (parent) return parent;
  }
  return undefined;
}

/** Put direct matches before results found through a parent organisation. */
export function searchAreas(areas: Area[], lookup: Map<number, Area>, query: string): Area[] {
  const term = query.trim().toLowerCase();
  if (term.length < 2) return [];
  const exact: Area[] = [];
  const direct: Area[] = [];
  const children: Area[] = [];
  for (const area of areas) {
    if (area.AreaCode.toLowerCase() === term || area.AreaOdsCode?.toLowerCase() === term) {
      exact.push(area);
    } else if (area.AreaName.toLowerCase().includes(term)) {
      direct.push(area);
    } else if (findKnownParentArea(area, lookup)?.AreaName.toLowerCase().includes(term)) {
      children.push(area);
    }
  }
  return [...exact, ...direct, ...children];
}

export function buildGeographyTree(areasByLevel: Map<number, Area[]>): GeographyNode | null {
  // England is the root
  const englandNode: GeographyNode = {
    code: 'E92000001',
    name: 'England',
    levelId: 1,
    children: [],
  };

  // Build maps for lookups
  const nodeByCode = new Map<string, GeographyNode>();
  const nodeById = new Map<number, GeographyNode>();
  nodeByCode.set(englandNode.code, englandNode);
  nodeById.set(1, englandNode); // England AreaID = 1

  // Process levels in order: Region -> ICB -> Sub-ICB -> PCN
  const levelOrder = [6, 7, 8, 4];

  for (const levelId of levelOrder) {
    const areas = areasByLevel.get(levelId);
    if (!areas) continue;

    for (const area of areas) {
      const node: GeographyNode = {
        code: area.AreaCode,
        name: area.AreaName,
        levelId,
        children: [],
      };

      nodeByCode.set(area.AreaCode, node);
      nodeById.set(area.AreaID, node);

      // Link to parent using Parents array
      if (area.Parents.length > 0) {
        const parentNode = area.Parents.map((parentId) => nodeById.get(parentId)).find(Boolean);
        if (parentNode) {
          node.parent = parentNode;
          parentNode.children.push(node);
        }
      }
    }
  }

  return englandNode;
}

export function findNode(root: GeographyNode, code: string): GeographyNode | null {
  if (root.code === code) return root;

  for (const child of root.children) {
    const found = findNode(child, code);
    if (found) return found;
  }

  return null;
}

export function getAncestors(node: GeographyNode): GeographyNode[] {
  const ancestors: GeographyNode[] = [];
  let current = node.parent;

  while (current) {
    ancestors.push(current);
    current = current.parent;
  }

  return ancestors;
}

export function getSiblings(node: GeographyNode): GeographyNode[] {
  if (!node.parent) return [];
  return node.parent.children.filter((n) => n.code !== node.code);
}

/**
 * Finds the current area that replaced a retired one (e.g. an ICB merged in April 2026).
 * The retired area's children are mapped to their current parents; returns the area only
 * when all children found in the current period point to the same one, so splits are
 * left unresolved. Children missing from the current period are ignored.
 */
export function findSuccessorArea(
  childAreaIds: number[],
  currentChildAreas: Area[],
  currentAreas: Area[],
): Area | null {
  const childById = new Map(currentChildAreas.map((a) => [a.AreaID, a]));
  const areaById = new Map(currentAreas.map((a) => [a.AreaID, a]));
  const successors = new Set<Area>();

  for (const childId of childAreaIds) {
    const child = childById.get(childId);
    const parent = child ? findKnownParentArea(child, areaById) : undefined;
    if (parent) successors.add(parent);
  }

  return successors.size === 1 ? [...successors][0] : null;
}
