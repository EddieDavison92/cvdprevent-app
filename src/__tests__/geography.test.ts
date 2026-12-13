import { describe, expect, it } from 'vitest';
import type { Area } from '@/lib/api/types';
import { findSuccessorArea, searchAreas } from '@/lib/utils/geography';

function area(AreaID: number, Parents: number[] = [], SystemLevelID = 7): Area {
  return { AreaID, AreaCode: `C${AreaID}`, AreaName: `Area ${AreaID}`, Parents, SystemLevelID, SystemLevelName: 'ICB' };
}

const wnl = area(8205);
const sel = area(8059);
const subIcbs = [area(7951, [8205], 8), area(7952, [8063, 8205], 8), area(7960, [8059], 8)];

describe('searchAreas', () => {
  it('puts codes and direct matches before children, including legacy parent lists', () => {
    const parent = { ...area(1), AreaName: 'Midlands' };
    const child = area(2, [90, 1]);
    const exact = { ...area(3), AreaOdsCode: 'MID' };
    const areas = [child, parent, exact];
    const lookup = new Map(areas.map(a => [a.AreaID, a]));
    expect(searchAreas(areas, lookup, ' mid ')).toEqual([exact, parent, child]);
    expect(searchAreas(areas, lookup, 'c2')).toEqual([child]);
    expect(searchAreas(areas, lookup, 'c')).toEqual([]);
  });
});

describe('findSuccessorArea', () => {
  it('maps a merged area to the current parent of its children', () => {
    expect(findSuccessorArea([7951, 7952], subIcbs, [wnl, sel])).toBe(wnl);
  });

  it('returns null when children now sit under different areas', () => {
    expect(findSuccessorArea([7951, 7960], subIcbs, [wnl, sel])).toBeNull();
  });

  it('returns null when no child is in the current period', () => {
    expect(findSuccessorArea([9999], subIcbs, [wnl, sel])).toBeNull();
  });
});
