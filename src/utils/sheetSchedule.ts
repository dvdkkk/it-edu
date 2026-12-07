import { useState, useEffect } from 'react';

export const SCHEDULE_SHEET_CSV_URL =
  'https://docs.google.com/spreadsheets/d/1qGjGea8cKHfza8-TKSY7KCivIjKYZiRngCgSWeMZ2OA/export?format=csv&gid=0';

/**
 * RFC 4180 compliant CSV parser that properly handles quoted newlines and escaped quotes.
 */
export const parseCsv = (csvText: string): string[][] => {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
};

/**
 * Extracts a cell value by A1 notation (e.g. "D8") from parsed CSV text.
 */
export const getCellFromCsv = (csvText: string, cellRef: string): string | null => {
  const match = /^([A-Z]+)(\d+)$/i.exec(cellRef.trim());
  if (!match) return null;

  const colLetters = match[1].toUpperCase();
  const rowNumber = parseInt(match[2], 10);

  let colIndex = 0;
  for (let i = 0; i < colLetters.length; i++) {
    colIndex = colIndex * 26 + (colLetters.charCodeAt(i) - 64);
  }
  colIndex -= 1;
  const rowIndex = rowNumber - 1;

  const rows = parseCsv(csvText);
  const rawValue = rows[rowIndex]?.[colIndex];
  if (typeof rawValue !== 'string') return null;

  const normalized = rawValue.replace(/\r\n/g, '\n').trim();
  return normalized.length > 0 ? normalized : null;
};

/**
 * Fetches cell D8 from Google Sheet ('시트1', gid=0) with cache-busting on every load/refresh.
 */
export const fetchLiveCourseSchedule = async (signal?: AbortSignal): Promise<string | null> => {
  const url = `${SCHEDULE_SHEET_CSV_URL}&_t=${Date.now()}`;
  const response = await fetch(url, {
    method: 'GET',
    cache: 'no-store',
    signal
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch schedule sheet: ${response.status}`);
  }

  const csvText = await response.text();
  return getCellFromCsv(csvText, 'D8');
};

/**
 * React hook that loads cell D8 from the Google Spreadsheet on mount/page refresh.
 */
export const useLiveCourseSchedule = (fallbackSchedule: string) => {
  const [schedule, setSchedule] = useState<string>(fallbackSchedule);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 5000);

    fetchLiveCourseSchedule(controller.signal)
      .then((value) => {
        if (value) {
          setSchedule(value);
        }
      })
      .catch((error) => {
        if ((error as Error).name !== 'AbortError') {
          console.error('Failed to load live schedule from Google Sheet:', error);
        }
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
        setIsLoading(false);
      });

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, []);

  return { schedule, isLoading };
};
