// Arrow-key movement in the picture picker: one row of tiles per set, rows of different lengths.

export interface RowSpot {
  row: number;
  col: number;
}

/**
 * Where a key moves the focus from `at`, given each row's tile count, or null when the key does not
 * move it. Left and Right stay in the row and stop at its ends; Home and End go to the row's ends;
 * Up and Down go to the row above or below, to the same place or the row's last tile if it is shorter.
 */
export function movePictureFocus(rowLengths: readonly number[], at: RowSpot, key: string): RowSpot | null {
  const length = rowLengths[at.row];
  if (length === undefined || length === 0) return null;
  const inRow = (col: number): RowSpot | null => {
    const next = Math.max(0, Math.min(length - 1, col));
    return next === at.col ? null : { row: at.row, col: next };
  };
  const toRow = (step: number): RowSpot | null => {
    for (let row = at.row + step; row >= 0 && row < rowLengths.length; row += step) {
      const size = rowLengths[row]!;
      if (size > 0) return { row, col: Math.min(at.col, size - 1) };
    }
    return null;
  };
  switch (key) {
  case "ArrowLeft": return inRow(at.col - 1);
  case "ArrowRight": return inRow(at.col + 1);
  case "Home": return inRow(0);
  case "End": return inRow(length - 1);
  case "ArrowUp": return toRow(-1);
  case "ArrowDown": return toRow(1);
  default: return null;
  }
}

/** The row and place of a picture among the rows, or null when no row has it. */
export function findPicture<T>(rows: readonly (readonly T[])[], id: T): RowSpot | null {
  for (let row = 0; row < rows.length; row++) {
    const col = rows[row]!.indexOf(id);
    if (col >= 0) return { row, col };
  }
  return null;
}
