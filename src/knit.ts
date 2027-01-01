/** A picture knitted into the sweater: SIZE rows of SIZE stitches, each a yarn letter or "." for none. */
export const SIZE = 12;
export const YARN = "RGWYBPOKN";

const drawn = (picture: string) => picture.trim().split(/\s+/);

/** Used when the AI is away or knits something that can't be read. */
export const PATTERNS: string[][] = [
  drawn(`............ .....YY..... .....GG..... ....GGGG.... ....RGGY.... ...GGGGGG... ...GYGGRG... ..GGGGGGGG.. ..RGGYGGGR.. .GGGGGGGGGG. .....NN..... .....NN.....`),
  drawn(`............ ..RR....RR.. .RWRR..RRRR. RWRRRRRRRRRR RRRRRRRRRRRR RRRRRRRRRRRR .RRRRRRRRRR. ..RRRRRRRR.. ...RRRRRR... ....RRRR.... .....RR..... ............`),
  drawn(`....WWWW.... ...WKWWKW... ...WWOOWW... ....WWWW.... ..RRRRRRRR.. ...WWWWWW... N.WWWKWWWW.N .NWWWWWWWWN. ..WWWKWWWW.. ..WWWWWWWW.. ...WWWWWW... ............`),
  drawn(`............ ..RR....RR.. .R..RYYR..R. ..RRRYYRRR.. PPPPPYYPPPPP PPPPPYYPPPPP YYYYYYYYYYYY PPPPPYYPPPPP PPPPPYYPPPPP PPPPPYYPPPPP PPPPPYYPPPPP ............`),
  drawn(`.....YY..... .....YY..... ....YYYY.... YYYYYYYYYYYY .YYKYYYYKYY. ..YYYYYYYY.. ...YYKKYY... ..YYYYYYYY.. ..YYYYYYYY.. .YYY....YYY. .YY......YY. ............`),
  drawn(`N.N......N.N .NN......NN. ..NN....NN.. ...NNNNNN... ..NNNNNNNN.. ..NWKNNWKN.. ..NNNNNNNN.. ...NNNNNN... ...NNRRNN... ....NRRN.... .....NN..... ............`),
];
export const COAL = drawn(`............ ............ ....KKKK.... ..KKKWKKKK.. .KKWKKKKKKK. .KKKKKKKKKK. KKKKKKKWKKKK KKKKKKKKKKKK KKWKKKKKKKKK .KKKKKKKKKK. ..KKKKKKKK.. ............`);

/** Forgives rows that are a stitch or two out, which models often get wrong. Null when there's no picture in it. */
export function readPattern(rows: unknown): string[] | null {
  if (!Array.isArray(rows) || rows.length < SIZE - 3) return null;
  const known = new RegExp(`[^${YARN}]`, "g");
  const tidy = Array.from({ length: SIZE }, (_, y) => String(rows[y] ?? "").toUpperCase().slice(0, SIZE).replace(known, ".").padEnd(SIZE, "."));
  const stitches = tidy.join("").replaceAll(".", "").length;
  return stitches >= 16 ? tidy : null;
}

export const spare = (place: number) => PATTERNS[place % PATTERNS.length]!;
