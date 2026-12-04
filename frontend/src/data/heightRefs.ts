// Things of a known height to compare the area's height above the sea with (HeightPicture).

export type HeightRef = 'house9' | 'motherland' | 'hoverla';

/** Heights in metres: a 9-storey block, the Motherland Monument in Kyiv, Hoverla (the highest point of Ukraine). */
export const REF_M: Record<HeightRef, number> = { house9: 30, motherland: 102, hoverla: 2061 };

/** The reference nearest in size to the area's highest ground: a block up to 150 m, the monument up to 600 m, else Hoverla. */
export const pickReference = (maxH: number): HeightRef => (maxH <= 150 ? 'house9' : maxH <= 600 ? 'motherland' : 'hoverla');

/** Where the river's label goes in the picture: left of the ground, or between ground and reference when the river is within 13 px of the sea line (where the sea label is). Always above its line, so inside the drawing. */
export const riverLabelPos = (riverY: number, seaY: number): { x: number; y: number } => ({
  x: Math.abs(riverY - seaY) < 13 ? 180 : 4,
  y: riverY - 3,
});
