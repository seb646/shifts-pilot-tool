import { parse } from 'csv-parse/sync'
import readXlsxFile from 'read-excel-file/node'

import type { Cell, Sheet } from './rows'

/** Reads every sheet of an .xlsx file, or a .csv file as one sheet named after the file. */
export async function readSheets(data: Buffer, fileName: string): Promise<Sheet[]> {
  if (/\.csv$/i.test(fileName)) {
    const rows = parse(data, { bom: true, relax_column_count: true, skip_empty_lines: true }) as string[][]
    return [{ file: fileName, sheet: fileName.replace(/\.csv$/i, ''), data: rows }]
  }
  if (!/\.xlsx$/i.test(fileName)) throw new Error(`${fileName}: use an .xlsx or .csv file.`)
  const sheets = await readXlsxFile(data)
  return sheets.map((s) => ({ file: fileName, sheet: s.sheet, data: s.data as Cell[][] }))
}
