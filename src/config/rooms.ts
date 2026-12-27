/**
 * Rooms in the forest. A room is a two-tile-wide aisle with rows of cells on both sides; one cell
 * (2x2 tiles) holds one building, big ones (shelter, barracks, altar) take a block of four.
 * Small rooms have few cells but a single door to defend, large ones the other way round.
 */
export const CELL = 2; // tiles per cell side
export const AISLE = 2; // aisle and door width in tiles
/** cells the shelter uses up */
export const SHELTER_CELLS = 4;
/** rows on the deep side of the aisle: big buildings need two */
export const DEEP_ROWS = 2;

export interface RoomPlan {
  cols: number;
  /** rows on the other side of the aisle */
  rows: 1 | 2;
  doors: 1 | 2;
}

/** One of each per map, so no two maps' neighbourhoods feel the same. Free cells: 8 to 24. */
export const ROOM_PLANS: RoomPlan[] = [
  { cols: 7, rows: 2, doors: 2 }, // 24 free cells
  { cols: 6, rows: 2, doors: 2 }, // 20
  { cols: 5, rows: 2, doors: 1 }, // 16
  { cols: 6, rows: 1, doors: 1 }, // 14
  { cols: 4, rows: 2, doors: 1 }, // 12
  { cols: 5, rows: 1, doors: 1 }, // 11
  { cols: 5, rows: 1, doors: 1 }, // 11
  { cols: 4, rows: 1, doors: 1 }, // 8
];

/** Distances (tiles) used when rooms are laid out on the map. */
export const ROOM_LAYOUT = {
  hedge: 2, // thickness of the tree wall
  path: 2, // open strip around the hedge, so every door is reachable
  edge: 6, // room to map edge
  fromPlaza: 11,
  fromLair: 14,
  fromLairRoad: 8,
  spacing: 20, // between room centres
};
