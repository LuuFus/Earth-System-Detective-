// Things of a known height to compare the area's height above the sea with (HeightPicture).

export type HeightRef = 'house9' | 'motherland' | 'hoverla';

/** Heights in metres: a 9-storey block, the Motherland Monument in Kyiv, Hoverla (the highest point of Ukraine). */
export const REF_M: Record<HeightRef, number> = { house9: 30, motherland: 102, hoverla: 2061 };

/** The reference nearest in size to the area's highest ground: a block up to 150 m, the monument up to 600 m, else Hoverla. */
export const pickReference = (maxH: number): HeightRef => (maxH <= 150 ? 'house9' : maxH <= 600 ? 'motherland' : 'hoverla');
