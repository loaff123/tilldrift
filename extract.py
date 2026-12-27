"""Optional. Read the EIA monthly state sales workbook from disk."""
import sys
from zipfile import ZipFile
from decimal import Decimal
import xml.etree.ElementTree as ET

with ZipFile(sys.argv[1]) as book:
    strings = [''.join(x.itertext()) for x in ET.fromstring(book.read('xl/sharedStrings.xml'))]
    rows = ET.fromstring(book.read('xl/worksheets/sheet1.xml')).find('{*}sheetData')
    result = []
    for row in rows[3:]:
        cells = {}
        for c in row[:6]:
            v = c.findtext('{*}v')
            cells[c.get('r')[0]] = strings[int(v)] if c.get('t') == 's' else v
        if cells.get('A') != '2024' or cells['C'] == 'US':
            continue
        def rounded(col):
            return format(Decimal(cells[col]), '.2f')
        result.append(f"2024-{int(cells['B']):02},{cells['C']},{rounded('F')},{rounded('E')}")
    if len(result) != 612:
        raise ValueError('Expected 50 states plus DC for 12 months')
    print('month,sku,units,revenue')
    print(*sorted(result), sep='\n')
